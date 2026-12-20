/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi Caisse · le service par plats (entrées, plats, desserts).
 *
 * Script classique, chargé après caisse-kitchen.js et avant caisse-app.js
 * (kiwi-caisse.html, liste data-caisse-script) : des déclarations de fonction
 * globales, comme caisse/counter-flow.js, qui lisent l'état de caisse-app.js
 * (tableOrders, carteState, kdsOrders…) à l'appel. Rien ne s'exécute au
 * chargement. Sorti ici parce que caisse-kitchen.js est à son plafond de taille.
 * ═══════════════════════════════════════════════════════════════════════════ */

    /* ═══════ SERVICE PAR PLATS · ENTRÉES, PLATS, DESSERTS ══════════════════
     * God mode › courseMenu (« Course menu », 29 nov. 2026), éteint par défaut.
     * Des restaurants qui servent entrée, plat, dessert ont refusé un minuteur
     * entre les services : c'est le serveur, ou le chef, qui réclame la suite.
     *
     * Le service d'un plat vient de sa catégorie (`cat.course`, réglée au
     * tableau de bord ; sinon devinée d'après son nom), et la ligne peut en
     * changer (`l.crs`). 0 = sans service : boissons, part tout de suite.
     * « Envoyer » ne lance que le premier service qui reste ; les suivants
     * attendent, annoncés « EN ATTENTE » sur le bon. « Réclamer les plats »
     * les lance (un bon RÉCLAME, son propre chrono). Un plat ajouté plus tard
     * attend derrière ce qui attend déjà ; s'il n'y a rien devant lui (le
     * dessert commandé après les plats), il part au prochain envoi.
     * Éteint, tout ce qui suit rend la main au « À suivre » d'origine. */
    function courseMenuOn() {
      try { const f = window.KiwiConfig && window.KiwiConfig.features; return !!f && f.courseMenu === true; } catch (_) { return false; }
    }
    /* GENERATED SHARED KiwiKitchenSides BEGIN */
    /* Copy of functions/api/_rules-kitchen-sides.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
    var KiwiKitchenSides = (function () {
      /* Un choix d'option qui est un article de la carte (un Coca choisi avec des
       * pancakes) part au poste de CET article, pas à celui du plat.
       *
       * Browse, 20 déc. 2026 : « Boissons à volonté · 50 MAD » se prend sur
       * n'importe quel plat, les boissons sortent au bar, et la vente reste UNE
       * ligne : un prix, une annulation, un partage. La ligne ne se coupe donc
       * jamais en base ni sur la note. Le choix porte seulement son poste, sur sa
       * vignette (`visuals[].station`), quand il diffère de celui du plat.
       *
       * openSides : ce que les postes lisent. Le plat sans ses choix envoyés
       * ailleurs, suivi d'une ligne à 0 MAD par choix, à son poste, dans la quantité
       * du plat. closeSides : le chemin inverse, les drapeaux « je prends » et
       * « prêt » reposés sur les vignettes, pour écrire la commande. */
      const sideStation = (dishStation, itemStation) => {
        const to = String(itemStation || '');
        return to && to !== String(dishStation || '') ? to : '';
      };
      const isSide = (v) => !!(v && v.station && v.name);
      const SIDE_FLAGS = ['stationAccepted', 'stationReady', 'recalledAt'];

      function openSides(lines) {
        const out = [];
        let held = [], formula = '';   // un menu composé reste d'un bloc : ses choix le suivent
        const flush = () => { out.push(...held); held = []; formula = ''; };
        for (const line of Array.isArray(lines) ? lines : []) {
          if (held.length && !(line && formula && line.formulaUid === formula)) flush();
          const visuals = line && Array.isArray(line.visuals) ? line.visuals : [];
          if (!visuals.some(isSide)) { out.push(line); continue; }
          const kept = visuals.filter((v) => !isSide(v));
          out.push({ ...line, visuals: kept, options: kept.length ? line.options : '', sidesOf: { visuals, options: line.options } });
          visuals.forEach((v, i) => {
            if (!isSide(v)) return;
            const side = { side: i + 1, name: v.name, qty: line.qty, unitPrice: 0, station: v.station,
              note: 'avec ' + line.name, options: '', visuals: [] };
            if (v.itemId) side.id = v.itemId;
            if (line.uid) side.uid = line.uid + '~s' + i;
            if (line.course != null) side.course = line.course;   // jamais le service (crs) : une boisson part tout de suite
            for (const k of SIDE_FLAGS) if (v[k] != null) side[k] = v[k];
            held.push(side);
          });
          formula = line.formulaUid || '';
          if (!formula) flush();
        }
        flush();
        return out;
      }

      function closeSides(lines) {
        const out = [];
        const owners = [];
        for (const line of Array.isArray(lines) ? lines : []) {
          if (line && line.side) {
            const owner = owners.find((o) => !o.done.has(line.side) && o.wants.has(line.side) && (!line.uid || line.uid === o.line.uid + '~s' + (line.side - 1)));
            if (owner) {
              owner.done.add(line.side);
              const v = { ...owner.line.visuals[line.side - 1] };
              for (const k of SIDE_FLAGS) { if (line[k] != null) v[k] = line[k]; else delete v[k]; }
              owner.line.visuals[line.side - 1] = v;
            }
            continue;
          }
          if (!line || !line.sidesOf) { out.push(line); continue; }
          const { sidesOf, ...dish } = line;
          dish.visuals = sidesOf.visuals.slice();
          if (sidesOf.options === undefined) delete dish.options; else dish.options = sidesOf.options;
          out.push(dish);
          owners.push({ line: dish, done: new Set(), wants: new Set(sidesOf.visuals.map((v, i) => (isSide(v) ? i + 1 : 0)).filter(Boolean)) });
        }
        return out;
      }

      /* Le bar a-t-il déjà pris le Coca d'un plat que la cuisine n'a pas touché ?
       * Alors la ligne est en préparation, pour « + » et « − » comme ailleurs. */
      const sideStarted = (line) => !!(line && Array.isArray(line.visuals) && line.visuals.some((v) => isSide(v) && v.stationAccepted === true));
      /* Le « + » d'un plat déjà pris repart à faire partout. */
      const freshSides = (visuals) => (Array.isArray(visuals) ? visuals : []).map((v) => {
        if (!isSide(v)) return v;
        const next = { ...v };
        for (const k of SIDE_FLAGS) delete next[k];
        return next;
      });
      return { sideStation, openSides, closeSides, sideStarted, freshSides };
    })();
    /* GENERATED SHARED KiwiKitchenSides END */
    /* Un choix d'option lié à un article de la carte (« Boisson : Coca ») sort au
       poste de cet article : le bar, pas la cuisine du plat. La note garde une
       ligne ; la règle est partagée avec la file et la tablette (KiwiKitchenSides). */
    function optionItem(o) {
      const g = o && o.c && (carteState.opts || []).find(x => x && x.id === o.g), c = g && g.choices.find(x => x.id === o.c);
      return c && c.itemId ? menuLineFind(x => String(x.id) === c.itemId) : null;
    }
    function kitchenVisuals(l) {
      const dish = l.station || kdsStationFor(menuLineFind(x => x.id === l.id));
      return (l.opts || []).flatMap(o => optVisuals([o]).map(v => {
        const item = optionItem(o), to = item ? KiwiKitchenSides.sideStation(dish, kdsStationFor(item)) : '';
        return to ? { ...v, station: to, itemId: String(item.id) } : v;
      }));
    }
    /* Les lignes telles que les postes les lisent : celles de cette caisse (opts) ou de la file (visuals). */
    function kitchenLines(lines) {
      return KiwiKitchenSides.openSides((Array.isArray(lines) ? lines : []).filter(Boolean).map(l => {
        if (!Array.isArray(l.opts) || !l.opts.length) return l;
        const visuals = kitchenVisuals(l);
        return visuals.some(v => v.station) ? { ...l, visuals, opts: l.opts.filter(o => kitchenVisuals({ ...l, opts: [o] }).every(v => !v.station)) } : l;
      }));
    }
    /* Une commande à emporter rouverte : chaque plat garde ses choix du bar, dans sa nouvelle quantité. */
    function keepKitchenSides(before, items) {
      const groups = [];
      (before || []).forEach(i => { if (i && i.side) { if (groups.length) groups[groups.length - 1].sides.push(i); } else if (i && i.kind !== 'formula-part') groups.push({ dish: i, sides: [] }); });
      return items.flatMap(it => {
        const at = groups.findIndex(g => (it.formulaUid ? g.dish.formulaUid === it.formulaUid : g.dish.n === it.n));
        return at < 0 ? [it] : [it, ...groups.splice(at, 1)[0].sides.map(s => ({ ...s, q: it.q }))];
      });
    }
    /* Copie exacte de assets/serveur-app.js et du tableau de bord (tools/course-menu-test.mjs). */
    function courseGuess(name) { const s = String(name || '').toLowerCase();
      if (/dessert|sucr[ée]|p[âa]tisser|glace|douceur|gourmandise|sweet/.test(s)) return 3;
      if (/entr[ée]e|starter|appeti[sz]er|hors[ -]d|mezz[eé]|soupe|tapas|antipast/.test(s)) return 1;
      if (/\bplats?\b|\bmains?\b|principa|tajine|couscous|grillade|viande|poisson|p[âa]tes|pasta|pizza|burger|sp[ée]cialit/.test(s)) return 2;
      return 0; }
    const COURSE_NAMES = { 1: 'Entrées', 2: 'Plats', 3: 'Desserts' };
    const courseTr = (x) => (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr(x);
    function courseName(n) { return (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr(COURSE_NAMES[n] || 'Sans service'); }
    function courseOfItem(m) {
      if (!m) return 0;
      const key = String(m.cat || '').toLowerCase().trim();
      const cat = key && carteState.cats ? carteState.cats.find(c => c && (c.id === m.cat || String(c.name || '').toLowerCase().trim() === key)) : null;
      const set = cat && cat.course != null && cat.course !== '' ? Math.round(+cat.course) : NaN;
      if (set >= 0 && set <= 3) return set;
      return courseGuess(cat ? cat.name : m.cat);
    }
    function lineCourse(l, all) {
      if (!l) return 0;
      if (l.crs != null && l.crs !== '') { const n = Math.round(+l.crs); if (n >= 0 && n <= 3) return n; }
      if (l.kind === 'formula') {
        const parts = (all || []).filter(p => p && p.kind === 'formula-part' && p.formulaUid && p.formulaUid === l.formulaUid);
        const cs = parts.map(p => lineCourse(p, all)).filter(c => c > 0);
        return cs.length ? Math.min(...cs) : 0;
      }
      return courseOfItem(menuLineFind(x => x.id === l.id));
    }
    /* Jusqu'où le prochain « Envoyer » va. Le service déjà lancé (le plus haut
       parti), ou, si rien n'attend déjà derrière lui, le premier qui reste. */
    function courseLimit(all) {
      let called = 0, waiting = false, next = 0;
      (all || []).forEach(l => { if (l && l.sent) called = Math.max(called, lineCourse(l, all)); });
      (all || []).forEach(l => {
        if (!l || l.sent || !(l.qty > 0) || l.orderProPending) return;
        const c = lineCourse(l, all);
        if (c <= called) return;
        if (l.committed) waiting = true;
        if (!next || c < next) next = c;
      });
      return waiting ? called : Math.max(called, next);
    }
    /* Le prochain service qui attend (celui que « Réclamer » lance), 0 sinon. */
    function courseNextWaiting(tableId) {
      const all = tableOrders[tableId] || [];
      let n = 0;
      all.forEach(l => { if (l && l.qty > 0 && !l.orderProPending && lineHeld(l, all)) { const c = lineCourse(l, all); if (!n || c < n) n = c; } });
      return n;
    }
    /* Les services de l'addition, dans l'ordre, pour l'addition 2027. */
    function tableCourses(tableId) {
      const all = tableOrders[tableId] || [];
      const out = [];
      [1, 2, 3, 0].forEach(n => {
        const ls = all.filter(l => l && l.qty > 0 && lineCourse(l, all) === n);
        if (!ls.length) return;
        const held = ls.filter(l => l.kind !== 'formula-part' && lineHeld(l, all));
        const state = held.length ? 'waiting' : ls.every(l => l.sent) ? 'sent' : 'next';
        out.push({ n, name: courseName(n), state, qty: held.reduce((s, l) => s + l.qty, 0), uids: ls.map(l => String(l.uid)) });
      });
      return out;
    }
    /* Un plat change de service sur l'addition (l'entrée prise en plat). */
    function setLineCourse(tableId, uid, n) {
      const line = (tableOrders[tableId] || []).find(l => l && String(l.uid) === String(uid));
      if (!line || line.sent || line.kind === 'formula') return;
      currentOrder().patchLine(line, { ["crs"]: Math.max(0, Math.min(3, Math.round(+n) || 0)) });
      try { persistShift(); } catch (_) {}
    }
    /* Réclamer un service : tout ce qui attend jusqu'à lui part, en un bon RÉCLAME.
       `dispatch` (dispatchTableUnsentToKitchen) vient de l'appelant, la cuisine
       de caisse-kitchen.js : ce fichier ne lit pas ses globales. */
    function fireTableCourse(tableId, n, dispatch) {
      if (!tableId || !(n > 0) || typeof dispatch !== 'function') return null;
      const all = tableOrders[tableId] || [];
      const held = all.filter(l => l && l.qty > 0 && l.kind !== 'formula-part' && lineHeld(l, all)).reduce((s, l) => s + l.qty, 0);
      const sent = dispatch(tableId, false, n);
      if (sent && sent.local) toast(courseTr(`Table ${tableId} · ${courseName(n).toLowerCase()} réclamé${n === 1 ? 'es' : 's'} en cuisine · ${courseSentQty(sent, held)} article${courseSentQty(sent, held) > 1 ? 's' : ''}`));
      try { refreshTableNode(tableId); } catch (_) {}
      if (selectedId === tableId) { try { mode === 'order' ? renderOrderPanel(tableId) : renderRightPanel(tableId); } catch (_) {} }
      return sent;
    }
    /* Le chef lance un service depuis un écran cuisine (le sien ou une
       tablette) : la demande arrive sur l'annonce (`following[].fire`, voir
       functions/api/order/_queue-courses.js). C'est cette caisse qui tient les
       plats, c'est donc elle qui fait la réclame, une seule fois. */
    const courseFireSeen = new Set();
    function courseFireRequests(o, dispatch) {
      if (!courseMenuOn() || !o || o.mode !== 'table' || !Array.isArray(o.following)) return;
      const fired = o.following.filter(i => i && Number(i.fire) > 0 && Number(i.crs) > 0);
      if (!fired.length) return;
      const n = Math.max(...fired.map(i => Number(i.crs)));
      const key = `${o.id}:${n}:${Math.max(...fired.map(i => Number(i.fire)))}`;
      if (courseFireSeen.has(key)) return;
      courseFireSeen.add(key);
      const tableId = typeof caisseTableId === 'function' ? caisseTableId(o.table) : o.table;
      if (!tableId || !(tableOrders[tableId] || []).some(l => l && !l.sent && l.qty > 0)) return;
      const next = courseNextWaiting(tableId);
      if (!next || next > n) return;
      const sent = fireTableCourse(tableId, n, dispatch);
      if (sent && sent.local) toast(courseTr(`Table ${tableId} · ${courseName(n).toLowerCase()} lancé${n === 1 ? 'es' : 's'} par la cuisine`));
    }
    /* « Lancer » sur l'écran cuisine de cette caisse : la table est ici, on
       réclame tout de suite ; sinon (plats gardés par le téléphone d'un
       serveur) on pose la demande sur le serveur. */
    function kdsFireCourse(o, n, dispatch) {
      if (!o || !(n > 0)) return;
      const tableId = o.table != null && typeof caisseTableId === 'function' ? caisseTableId(o.table) : o.table;
      const next = tableId ? courseNextWaiting(tableId) : 0;
      if (next && next <= n) { fireTableCourse(tableId, n, dispatch); return; }
      if (!o.opId || !opMerchant()) { toast(courseTr('Rien à lancer sur cette caisse pour cette table'), 'danger'); return; }
      (o.following || []).forEach(i => { if (i && (i.crs || 0) <= n) i.fire = Date.now(); });
      kdsPaint();
      fetch('/api/order/queue', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant: opMerchant(), fireCourse: { id: o.opId, crs: n } }) })
        .then(r => r.ok ? toast(courseTr(`Table ${o.table} · ${courseName(n).toLowerCase()} demandés au serveur`))
          : Promise.reject(new Error(String(r.status))))
        .catch(() => { (o.following || []).forEach(i => { if (i && (i.crs || 0) <= n) delete i.fire; }); kdsPaint(); toast(courseTr('Demande non envoyée · réessayez'), 'danger'); });
    }

    /* Le mot du bouton quand seule une suite attend : « Réclamer les plats · 4 »
       au service par plats, « Envoyer la suite · 4 » sinon. */
    /* Ce qu'une réclame a vraiment envoyé (le bon RÉCLAME), pour le toast. */
    function courseSentQty(sent, fallback) {
      const items = sent && sent.local && sent.local.items;
      return Array.isArray(items) && items.length ? items.reduce((s, i) => s + (Number(i.q) || 0), 0) : fallback;
    }
    function tableSuiteLabel(tableId, qty) {
      const n = courseMenuOn() ? courseNextWaiting(tableId) : 0;
      /* Le compte du bouton : ce que la réclame envoie (les plats), pas les desserts qui attendent derrière. */
      const sends = n ? tableCourses(tableId).filter(c => c.n && c.n <= n).reduce((s, c) => s + c.qty, 0) : qty;
      return n ? `Réclamer les ${courseName(n).toLowerCase()} · ${sends || qty}` : `Envoyer la suite · ${qty}`;
    }

    /* ── Le bon papier ───────────────────────────────────────────────────── */
    /* « RÉCLAME PLATS · CUISINE » : le titre d'un bon de service réclamé. */
    function courseTicketPrefix(order) {
      return courseMenuOn() && order && order.course === 'suite' && COURSE_NAMES[order.crs] ? 'RÉCLAME ' + COURSE_NAMES[order.crs].toUpperCase() + ' · ' : '';
    }
    /* L'annonce du bon, rangée par service pour « EN ATTENTE · PLATS »
       (escpos.js › kitchen). Sans service, la liste « À SUIVRE » d'origine. */
    function courseFollowingPaper(following, sid, fallback, kitchenPaperItems) {   /* kitchenPaperItems passé par kitchen-paper.js */
      const list = Array.isArray(following) ? following : [];
      if (!list.some(i => i && i.crs)) return kitchenPaperItems(list, sid, fallback).map(i => ({ qty: i.qty, name: i.name }));
      const out = [];
      [1, 2, 3].forEach(n => kitchenPaperItems(list.filter(i => i && i.crs === n), sid, fallback)
        .forEach(i => out.push({ qty: i.qty, name: i.name, crs: n, course: COURSE_NAMES[n].toUpperCase() })));
      return out;
    }

    /* ── L'écran cuisine ─────────────────────────────────────────────────── */
    /* Les services qui attendent derrière ce bon, avec leur « Lancer ». Montré
       aussi sur un bon prêt : c'est à ce moment que le chef appelle la suite. */
    function courseKdsWaiting(o) {
      if (!courseMenuOn() || !o || !Array.isArray(o.following) || !o.following.some(i => i && i.crs)) return null;
      const tr = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr;
      const out = [];
      [1, 2, 3].forEach(n => {
        const its = o.following.filter(i => i && i.crs === n);
        if (!its.length) return;
        out.push({ crs: n, label: tr('En attente') + ' · ' + courseName(n), items: its.map(i => `${i.q}× ${i.n}`).join(', '),
          fire: tr('Lancer les ' + COURSE_NAMES[n].toLowerCase()), asked: its.some(i => Number(i.fire) > 0) ? tr('Demandé') : '' });
      });
      return out.length ? out : null;
    }
    /* L'ancienne peau de l'écran cuisine (caisse-kitchen/kds-model.js) : les mêmes
       blocs « En attente · Desserts » et leur « Lancer », en HTML. La cuisine
       passe dispatchTableUnsentToKitchen au rendu ; le clic s'en sert. */
    let courseDispatchFn = null;
    const courseEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    function courseKdsLegacy(o, dispatch) {
      if (typeof dispatch === 'function') courseDispatchFn = dispatch;
      const w = courseKdsWaiting(o) || [];
      return w.map(x => `<div class="kit-following kit-course-wait"><span>${courseEsc(x.label)} · ${courseEsc(x.items)}</span>${x.asked
        ? `<span>${courseEsc(x.asked)}</span>`
        : `<button type="button" data-kit-fire="${courseEsc(o.num)}" data-kit-crs="${x.crs}">${courseEsc(x.fire)}</button>`}</div>`).join('');
    }
    if (typeof document !== 'undefined') document.addEventListener('click', (e) => {   /* le seul geste posé au chargement */
      const b = e.target && e.target.closest && e.target.closest('[data-kit-fire]');
      if (!b || b.disabled) return;
      e.stopPropagation();
      b.disabled = true;
      kdsFireCourse(kdsOrders.find(x => String(x.num) === b.getAttribute('data-kit-fire')), Number(b.getAttribute('data-kit-crs')), courseDispatchFn);
    });
    function courseKdsChip(o) {
      return courseMenuOn() && o && COURSE_NAMES[o.crs] ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Réclame') + ' · ' + courseName(o.crs) : '';
    }
    /* Un bon venu d'un autre appareil (téléphone du serveur) : son service et
       son annonce, comme un bon de cette caisse. */
    function courseFromQueue(t, o, kdsStationForName) {   /* kdsStationForName passé par orderpro-ingest.js */
      if (!t || !o) return;
      const lines = Array.isArray(o.lines) ? o.lines : [];
      if (lines.some(l => l && l.course === 'suite')) { t.course = 'suite'; t.crs = Math.max(0, ...lines.map(l => Number(l && l.crs) || 0)); }
      const f = Array.isArray(o.following) ? o.following.filter(i => i && i.name) : [];
      if (!f.length) { delete t.following; return; }
      t.following = f.map(i => ({ q: Math.max(1, Number(i.qty) || 1), n: String(i.name), crs: Number(i.crs) || 0,
        ...(Number(i.fire) > 0 ? { fire: Number(i.fire) } : {}),
        stations: [(i.station && kdsStations().some(s => s.id === i.station)) ? i.station : kdsStationForName(i.name)] }));
    }

    /* ── L'addition 2027 ─────────────────────────────────────────────────── */
    /* L'addition du kit (k-bill) range ses lignes par service quand la page
       lui donne `courses`, et propose sur une ligne ouverte de changer de
       service. Les mots viennent d'ici. */
    function courseDecorate(b, tableId) {
      if (!b || !courseMenuOn() || !tableId || !tableOrders[tableId]) return b;
      const all = tableOrders[tableId];
      const tr = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr;
      const STATE = { sent: 'Envoyé', waiting: 'En attente', next: 'Au prochain envoi' };
      b.courses = tableCourses(tableId).map(c => ({ n: c.n, label: c.name, state: tr(STATE[c.state]), uids: c.uids,
        fire: c.state === 'waiting' && c.n === courseNextWaiting(tableId) ? tr('Réclamer les ' + COURSE_NAMES[c.n].toLowerCase()) : '' }));
      const choices = [1, 2, 3, 0].map(n => ({ n, label: tr(n ? COURSE_NAMES[n].replace(/s$/, '') : 'Direct') }));
      (b.lines || []).forEach(l => {
        const line = all.find(x => x && String(x.uid) === String(l.id));
        if (line && !line.sent && !line.kind) l.course = { n: lineCourse(line, all), choices };
      });
      b.sendCount = (b.lines || []).filter(l => { const line = all.find(x => x && String(x.uid) === String(l.id)); return line && !line.sent && !lineHeld(line, all); }).length;
      return b;
    }
