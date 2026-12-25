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
      /* Ce que chaque poste reçoit d'une ligne de commande. Deux réglages du patron,
       * une seule règle (Browse, 20 déc. 2026) :
       *
       * · un choix d'option qui est un article de la carte (un Coca choisi avec des
       *   pancakes) part au poste de CET article. Il porte son poste sur sa vignette
       *   (`visuals[].station`) quand il diffère de celui du plat ;
       * · une section envoyée à plusieurs postes (les desserts au comptoir ET en
       *   cuisine). La ligne garde son poste principal (`station`) et porte les
       *   autres dans `also`, chacun avec ses drapeaux « je prends » et « prêt ».
       *
       * La vente reste UNE ligne : un prix, une annulation, un partage. Rien ne se
       * coupe en base ni sur la note.
       *
       * openSides : ce que les postes lisent. La ligne, suivie d'une ligne à 0 MAD par
       * choix servi ailleurs et par poste en plus (`copy`). closeSides : le chemin
       * inverse, les drapeaux reposés à leur place, pour écrire la commande. */
      const SIDE_FLAGS = ['stationAccepted', 'stationReady', 'recalledAt'];
      const flagsOf = (from) => Object.fromEntries(SIDE_FLAGS.filter((k) => from[k] != null).map((k) => [k, from[k]]));
      const bare = (from) => Object.fromEntries(Object.entries(from).filter(([k]) => !SIDE_FLAGS.includes(k)));
      const alsoOf = (x) => (x && Array.isArray(x.also) ? x.also : []).filter((a) => a && a.station);
      const isSide = (v) => !!(v && v.station && v.name);

      /* Les postes en plus du principal, sans doublon, prêts à voyager sur la ligne. */
      const alsoStations = (station, also) => [...new Set((Array.isArray(also) ? also : []).map((a) => String((a && a.station) || (typeof a === 'string' ? a : ''))))]
        .filter((id) => id && id !== String(station || '')).map((id) => ({ station: id }));

      /* Tous les postes d'un article ou d'une ligne, le principal d'abord. */
      const stationsOf = (x) => [String(x.station || ''), ...alsoOf(x).map((a) => a.station)];

      /* Où part un choix lié, vu les postes du plat et ceux de l'article : rien si le
       * plat y va déjà ; `stay` quand un poste commun le prépare avec le plat. */
      function sideStations(dish, item) {
        const to = item.filter((id) => id && !dish.includes(id));
        if (!to.length) return {};
        const also = alsoStations(to[0], to);
        return { station: to[0], ...(also.length ? { also } : {}), ...(item.some((id) => dish.includes(id)) ? { stay: true } : {}) };
      }

      /** @param {any} line */
      const copies = ({ also, ...base }, from, key, uid, twin) => alsoOf(from).map((a, k) => ({ ...bare(base), side: key + 'c' + k, copy: true, twin,
        unitPrice: 0, station: a.station, ...(uid ? { uid: uid + 'c' + k } : {}), ...flagsOf(a) }));

      function openSides(lines) {
        const out = [];
        let held = [], formula = '';   // un menu composé reste d'un bloc : ses lignes en plus le suivent
        const flush = () => { out.push(...held); held = []; formula = ''; };
        (Array.isArray(lines) ? lines : []).forEach((line, at) => {
          if (held.length && !(line && formula && line.formulaUid === formula)) flush();
          const visuals = line && Array.isArray(line.visuals) ? line.visuals : [];
          const opened = !!line && !!(line.sidesOf || line.side);   // déjà ouverte : rien à refaire
          const sided = !opened && visuals.some(isSide), copied = !opened && alsoOf(line).length > 0;
          if (!sided && !copied) { out.push(line); return; }
          const twin = String(line.uid || '#' + at), dish = { ...line };
          if (sided) {
            dish.visuals = visuals.filter((v) => !isSide(v) || v.stay);
            if (!dish.visuals.length) dish.options = '';
          }
          if (copied) held.push(...copies(dish, line, '', line.uid && line.uid + '~', twin));
          out.push({ ...dish, ...(copied ? { twin } : {}), sidesOf: { sided, visuals, options: line.options } });
          visuals.forEach((v, i) => {
            if (!isSide(v)) return;
            const side = { side: i + 1, name: v.name, qty: line.qty, unitPrice: 0, station: v.station,
              note: 'avec ' + line.name, options: '', visuals: [] };
            if (v.itemId) side.id = v.itemId;
            if (line.uid) side.uid = line.uid + '~s' + i;
            if (line.course != null) side.course = line.course;   // jamais le service (crs) : une boisson part tout de suite
            const more = copies(side, v, String(i + 1), side.uid, twin + '~s' + i);
            held.push({ ...side, ...(more.length ? { twin: twin + '~s' + i } : {}), ...flagsOf(v) }, ...more);
          });
          formula = line.formulaUid || '';
          if (!formula) flush();
        });
        flush();
        return out;
      }

      /* La place d'une ligne ajoutée : la vignette `n`, le poste en plus `c0`, ou celui d'une vignette `2c0`. */
      function homeOf(dish, key) {
        const [, i, k] = /^(\d*)(?:c(\d+))?$/.exec(String(key)) || [];
        const n = Number(i || 0), from = n ? dish.visuals && dish.visuals[n - 1] : dish;
        if (!from || (!n && k == null)) return null;
        return k == null ? { list: dish.visuals, at: n - 1, uid: '~s' + (n - 1) }
          : { list: from.also, at: +k, uid: '~' + (n ? 's' + (n - 1) : '') + 'c' + k };
      }

      function closeSides(lines) {
        const out = [];
        const owners = [];
        for (const line of Array.isArray(lines) ? lines : []) {
          if (line && line.side) {
            for (const owner of owners) {
              const home = owner.done.has(String(line.side)) ? null : homeOf(owner.line, line.side);
              if (!home || !home.list || !home.list[home.at] || !home.list[home.at].station || (line.uid && line.uid !== owner.line.uid + home.uid)) continue;
              owner.done.add(String(line.side));
              home.list[home.at] = { ...bare(home.list[home.at]), ...flagsOf(line) };
              break;
            }
            continue;
          }
          if (!line || !line.sidesOf) { out.push(line); continue; }
          const { sidesOf, twin, ...dish } = line;
          if (sidesOf.sided) {
            dish.visuals = sidesOf.visuals.map((v) => (v && Array.isArray(v.also) ? { ...v, also: alsoOf(v) } : v));
            if (sidesOf.options === undefined) delete dish.options; else dish.options = sidesOf.options;
          }
          if (Array.isArray(dish.also)) dish.also = alsoOf(dish);
          out.push(dish);
          owners.push({ line: dish, done: new Set() });
        }
        return out;
      }

      /* Ce qu'un écran affiche : chaque plat une seule fois. « Toutes » montre la
       * ligne ; un poste en plus montre la sienne à la place de la ligne. */
      function stationLines(lines, station, stationOf = (l) => l.station) {
        if (!station || station === 'all') return lines.filter((l) => !(l && l.copy));
        const mine = (l) => !!(l && l.copy && stationOf(l) === station);
        const here = new Set(lines.filter(mine).map((l) => l.twin));
        return lines.filter((l) => (l && l.copy ? mine(l) : !(l && l.twin && here.has(l.twin))));
      }

      /* Un autre poste a-t-il déjà pris sa part d'un plat que le sien n'a pas touché ?
       * Alors la ligne est en préparation, pour « + » et « − » comme ailleurs. */
      const taken = (x) => x.stationAccepted === true;
      const sideStarted = (line) => !!line && (alsoOf(line).some(taken)
        || (Array.isArray(line.visuals) ? line.visuals : []).some((v) => isSide(v) && (taken(v) || alsoOf(v).some(taken))));
      /* Le « + » d'un plat déjà pris repart à faire partout. */
      const freshSides = (line) => ({
        ...(Array.isArray(line.visuals) ? { visuals: line.visuals.map((v) => (isSide(v) ? { ...bare(v), ...(v.also ? { also: alsoOf(v).map(bare) } : {}) } : v)) } : {}),
        ...(Array.isArray(line.also) ? { also: alsoOf(line).map(bare) } : {}),
      });
      return { alsoStations, stationsOf, sideStations, openSides, closeSides, stationLines, sideStarted, freshSides };
    })();
    /* GENERATED SHARED KiwiKitchenSides END */
    /* Un choix d'option lié à un article de la carte (« Boisson : Coca ») sort au
       poste de cet article : le bar, pas la cuisine du plat. La note garde une
       ligne ; la règle est partagée avec la file et la tablette (KiwiKitchenSides). */
    function optionItem(o) {
      const g = o && o.c && (carteState.opts || []).find(x => x && x.id === o.g), c = g && g.choices.find(x => x.id === o.c);
      return c && c.itemId ? menuLineFind(x => String(x.id) === c.itemId) : null;
    }
    /* Les postes d'un article : celui de sa section, puis les autres postes où elle part aussi. */
    function itemStations(m, station) {
      const known = (m && Array.isArray(m.also) ? m.also : []).filter(id => kdsStations().some(s => s.id === id)), main = station || kdsStationFor(m);
      return { station: main, also: KiwiKitchenSides.alsoStations(main, known) };
    }
    /* Ceux d'une ligne de la note : figés si la file les a posés, sinon ceux de la carte. */
    function lineStations(l, bare) {
      const own = itemStations(menuLineFind(x => x.id === l.id), l.station), also = Array.isArray(l.also) ? l.also : own.also;
      return bare && !also.length ? { station: own.station } : { station: own.station, also };
    }
    function kitchenVisuals(l) {
      const dish = KiwiKitchenSides.stationsOf(lineStations(l));
      return (l.opts || []).flatMap(o => optVisuals([o]).map(v => {
        const item = optionItem(o), to = item ? KiwiKitchenSides.sideStations(dish, KiwiKitchenSides.stationsOf(itemStations(item))) : {};
        return to.station ? { ...v, ...to, itemId: String(item.id) } : v;
      }));
    }
    /* Les lignes telles que les postes les lisent : celles de cette caisse (opts) ou de la file (visuals). */
    function kitchenLines(lines, own) {
      return KiwiKitchenSides.openSides((Array.isArray(lines) ? lines : []).filter(Boolean).map(line => {
        const also = own ? lineStations(line).also : [], l = also.length ? { ...line, also } : line;
        if (!Array.isArray(l.opts) || !l.opts.length) return l;
        const visuals = kitchenVisuals(l);
        return visuals.some(v => v.station) ? { ...l, visuals, opts: l.opts.filter(o => kitchenVisuals({ ...l, opts: [o] }).every(v => !v.station || v.stay)) } : l;
      }));
    }
    /* Un service repris peut contenir des lignes d'une version précédente : des
       frais parmi les plats, un plat sans poste. Une seule suffisait à arrêter
       l'écran de toute la cuisine : elles sont remises en ordre avant lecture. */
    function kitchenLinesReady(o) {
      if (o.items.some(i => !i || i.kind === 'fee')) o.items = o.items.filter(i => i && i.kind !== 'fee');
      o.items.forEach((i) => {
        if (!Array.isArray(i.stations) || !i.stations.length) i.stations = [kdsStationFor(menuLineFind(m => m.name === i.n))];
      });
    }
    /* Ce qu'un poste (ou « Toutes ») affiche d'un bon : chaque plat une seule fois. */
    function kdsShown(items, station) { return KiwiKitchenSides.stationLines(items, station == null ? kdsActiveStation : station, i => i.stations[0]); }
    /* Une commande à emporter rouverte : chaque plat garde ses choix du bar, dans sa nouvelle quantité. */
    function keepKitchenSides(before, items) {
      const groups = [];
      (before || []).forEach(i => { if (i && i.side) { if (groups.length) groups[groups.length - 1].sides.push(i); } else if (i && i.kind !== 'formula-part') groups.push({ dish: i, sides: [] }); });
      return items.flatMap(it => {
        const at = groups.findIndex(g => (it.formulaUid ? g.dish.formulaUid === it.formulaUid : g.dish.n === it.n));
        if (at >= 0) { const { dish, sides } = groups.splice(at, 1)[0]; return [{ ...it, ...(dish.twin ? { twin: dish.twin } : {}) }, ...sides.map(s => ({ ...s, q: it.q }))]; }
        const m = menuLineFind(x => x.name === it.n), also = m ? itemStations(m).also : [], twin = '+' + it.n;
        return also.length ? [{ ...it, twin }, ...also.map((a, k) => ({ ...it, p: 0, cmt: '', side: 'c' + k, copy: true, twin, stations: [a.station] }))] : [it];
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
      return Array.isArray(items) && items.length ? items.filter(i => !i.side).reduce((s, i) => s + (Number(i.q) || 0), 0) : fallback;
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
        const its = o.following.filter(i => i && i.crs === n && !i.copy);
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
