/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · BOUTIQUE CATALOG · le journal du stock
 * ---------------------------------------------------------------------------
 * Une partie de window.KiwiBoutiqueCatalog (assets/boutique-catalog.js), sortie
 * du fichier principal telle quelle : le stock comme journal (socle + mouvements),
 * son repli (compaction), les suppressions datées, et la fusion de deux copies
 * du catalogue. Aucun réseau ici, aucun écouteur : des règles sur un document.
 *
 * Ce fichier ne fait que DÉCLARER des fabriques (celle-ci, puis `sync` et `csv`
 * plus bas) ; c'est boutique-catalog.js qui les appelle, avec l'état qu'il
 * possède (`core.db`). À charger AVANT boutique-catalog.js.
 *
 * Les deux moitiés de ce fichier (journal du stock, puis échanges avec le
 * serveur et export) étaient deux fichiers ; réunies telles quelles pour tenir
 * le nombre de <script src> des coquilles (tools/file-size-ratchet-test.mjs).
 * ═══════════════════════════════════════════════════════════════════════════ */
window.__kiwiBoutiqueCatalogParts = window.__kiwiBoutiqueCatalogParts || {};
window.__kiwiBoutiqueCatalogParts.ledger = function (core) {
  'use strict';

  /* ═══ LE STOCK EST UN JOURNAL, PAS UN NOMBRE ════════════════════════════════
   *
   * Première version : chaque déclinaison portait `stock`, un nombre, et la
   * fusion gardait celui de l'appareil local. Un onglet resté ouvert
   * réécrasait donc le stock vendu par la caisse, indéfiniment (cf. 4 078).
   *
   * Deuxième version : `stockAt`, un horodatage, et la fusion gardait le plus
   * récent. Ça règle l'écrasement par un document périmé — mais pas le vrai
   * problème du comptage à deux mains : DEUX VENTES SIMULTANÉES NE S'ADDITIONNENT
   * PAS. La caisse vend 2 (10 → 8), le tableau de bord en vend 1 (10 → 9) dans
   * la même minute ; « le plus récent gagne » retient 8 ou 9, jamais 7. Un
   * article part sans sortir du stock, et personne ne peut le voir.
   *
   * Un nombre absolu ne PEUT pas fusionner : il dit où l'on est arrivé, pas ce
   * qui s'est passé. Deux personnes qui décrivent leur arrivée ne se
   * réconcilient pas ; deux personnes qui décrivent leurs PAS, si.
   *
   * D'où ce modèle, à deux étages :
   *
   *   · UN SOCLE. `base` + `baseAt` — un comptage ABSOLU, posé par un geste qui
   *     affirme un état : création de la déclinaison, inventaire physique,
   *     saisie directe d'une quantité. Il ANNULE tout ce qui précède : quand on
   *     compte les cartons à la main, l'historique d'avant ne discute pas.
   *
   *   · DES MOUVEMENTS. `db.moves` — une vente, un retour, une réception, un
   *     ±1 au comptoir : chacun est une écriture IMMUABLE, avec un id unique
   *     par appareil, un delta et un instant. Deux appareils qui vendent en
   *     même temps produisent deux mouvements DIFFÉRENTS, donc l'union les
   *     garde tous les deux, donc les deux ventes comptent. Idempotent : le
   *     même mouvement reçu deux fois reste un mouvement.
   *
   * `stock` continue d'exister, matérialisé (socle + somme des mouvements
   * postérieurs). Les cent lecteurs de `v.stock` — grilles, ruptures, valeur
   * d'inventaire, étiquettes, recherche — n'ont pas à savoir tout ceci. Seuls
   * les ÉCRIVAINS et la fusion changent.
   *
   * COMPACTION. Un journal qui ne se vide jamais finit par peser plus que le
   * catalogue. Au-delà de 11 000 mouvements, les plus anciens sont REPLIÉS dans
   * le socle — jamais jetés : `base += Σ deltas`, `baseAt = leur dernier
   * instant`. Le stock matérialisé ne bouge pas d'une unité. Et comme la règle
   * de fusion ne retient que les mouvements POSTÉRIEURS au socle le plus
   * récent, un appareil qui a compacté et un appareil qui ne l'a pas encore
   * fait arrivent au même nombre.
   * ══════════════════════════════════════════════════════════════════════════ */
  /* GENERATED SHARED KiwiCatalogRules BEGIN */
  /* Copy of functions/api/_rules-catalog.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiCatalogRules = (function () {
    /* Catalogue merge and compaction. Server thresholds and reservation boundaries are authoritative. */
    const MOVE_MAX = 11000;
    function baseOf(v) { return v && v.base != null ? (+v.base || 0) : Math.max(0, +(v && v.stock) || 0); }
    function baseAtOf(v) { return +(v && (v.baseAt || v.stockAt)) || 0; }
    function pruneTombs(map, time) {
      const out = Object.create(null);
      for (const id of Object.keys(map || {})) if ((+map[id] || 0) > time - 180 * 86400000) out[id] = +map[id];
      return out;
    }
    function materialize(data) {
      const by = new Map();
      for (const v of data.variants || []) {
        by.set(v.id, { v, n: Number(v.base != null ? v.base : v.stock) || 0, at: Number(v.baseAt || v.stockAt) || 0 });
      }
      for (const m of data.moves || []) {
        const slot = m && by.get(m.vid);
        if (slot && Number(m.at) > slot.at) slot.n += Number(m.d) || 0;
      }
      for (const { v, n } of by.values()) v.stock = Math.max(0, Math.round(n));
      return data;
    }

    function compactForWrite(data) {
      const moves = Array.isArray(data.moves) ? data.moves.slice() : [];
      if (moves.length <= MOVE_MAX) return data;
      const by = new Map((data.variants || []).map((v) => [v.id, v]));
      const foldable = moves.filter((m) => m && m.why !== 'reserve')
        .sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
      const foldIds = new Set(foldable.slice(0, Math.max(0, moves.length - 10000)).map((m) => m.id));
      /* Le socle replié prend l'instant du plus récent mouvement replié, et tout
       * mouvement de même date ou plus ancien cesse alors de compter. Un mouvement
       * GARDÉ plus ancien (une réservation en ligne, jamais repliée, ou un ex aequo
       * à la milliseconde) serait donc effacé du stock : jusqu'au 22 octobre 2026 la
       * pièce réservée revenait en vente, puis une seconde fois à la libération. On
       * ne replie, par déclinaison, que ce qui précède strictement son plus ancien
       * mouvement gardé. */
      const keptFrom = new Map();
      for (const m of moves) {
        if (!m || foldIds.has(m.id)) continue;
        const at = Number(m.at || 0);
        if (!keptFrom.has(m.vid) || at < keptFrom.get(m.vid)) keptFrom.set(m.vid, at);
      }
      for (const m of foldable) {
        if (foldIds.has(m.id) && keptFrom.has(m.vid) && Number(m.at || 0) >= keptFrom.get(m.vid)) foldIds.delete(m.id);
      }
      const folded = new Map();
      for (const m of moves) {
        if (!foldIds.has(m.id)) continue;
        const v = by.get(m.vid);
        if (!v || Number(m.at || 0) <= Number(v.baseAt || v.stockAt || 0)) continue;
        const f = folded.get(v.id) || { d: 0, at: Number(v.baseAt || v.stockAt || 0) };
        f.d += Number(m.d) || 0; f.at = Math.max(f.at, Number(m.at) || 0); folded.set(v.id, f);
      }
      for (const [id, f] of folded) {
        const v = by.get(id); v.base = Number(v.base != null ? v.base : v.stock) + f.d; v.baseAt = f.at;
      }
      data.moves = moves.filter((m) => !foldIds.has(m.id));
      return materialize(data);
    }

    /* ── Per-field clocks ────────────────────────────────────────────────────────
     * The catalogue used to keep a whole record from the device with the newer
     * metaAt: a price changed offline on one till was lost when another device
     * renamed the same product later. A record edited through touchFields now
     * carries one clock per field:
     *   fieldRest  the clock of every field not listed in fieldAt
     *   fieldAt    fields edited after fieldRest, each with its own clock
     *   fieldBase  for each field in fieldAt, the clock of the value that edit replaced
     *   fieldMeta  equal to metaAt while the map is current
     * A device still running older code rewrites metaAt without the map; fieldMeta
     * then differs and the record counts as edited whole at metaAt, exactly as
     * before. Two devices that change DIFFERENT fields both keep their edit. Two
     * devices that change the SAME field without having seen each other's edit
     * keep the later value, and the other value is filed on the record under
     * `conflicts` for the merchant to review. A later edit of that field resolves
     * it, on every device. */
    const CATEGORY_FIELDS = ['name', 'color', 'order', 'parentId'];   // parentId : la sous-catégorie (un seul niveau, inventaire intelligent)
    const PRODUCT_FIELDS = ['legacyId', 'name', 'categoryId', 'priceMAD', 'cost', 'art', 'artPicked', 'kind', 'flag', 'grad',
      'marque', 'format', 'servicePieces', 'piecePriceMAD', 'motif', 'fragile', 'ownership', 'consignor',
      'supplierId', 'parLevel', 'reorderLevel', 'sku', 'createdAt', 'archived', 'online', 'soldBy', 'noReturn'];
    const VARIANT_FIELDS = ['productId', 'colorId', 'colorFamily', 'colorSource', 'colorSourceHex', 'colorWas',
      'colorLabel', 'colorHex', 'size', 'sku', 'note'];
    /* Fields a merchant reviews when two devices disagree. The others follow
       them (a colour's label and hex move with its colorId) or are bookkeeping. */
    const REVIEWED_FIELDS = {
      categories: ['name', 'color'],
      products: ['name', 'categoryId', 'priceMAD', 'cost', 'piecePriceMAD', 'sku', 'archived', 'parLevel', 'reorderLevel', 'supplierId', 'marque'],
      variants: ['colorId', 'size', 'sku', 'note'],
    };
    const CONFLICTS_MAX = 20;
    const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    function current(rec) {
      return !!rec && rec.fieldMeta != null && +rec.fieldMeta === (+rec.metaAt || 0) && rec.fieldAt && typeof rec.fieldAt === 'object';
    }
    /* The clock and base of one field. */
    function fieldClock(rec, f) {
      const meta = +(rec && rec.metaAt) || 0;
      if (!current(rec)) return { at: meta, base: null };
      const at = rec.fieldAt[f];
      if (at == null) return { at: +rec.fieldRest || 0, base: null };
      const base = rec.fieldBase && rec.fieldBase[f] != null ? +rec.fieldBase[f] : null;
      return { at: +at, base };
    }
    /* Stamp an edit: every field whose value differs from `before` gets clock t. */
    function touchFields(rec, before, fields, t, force) {
      const clocks = {};
      for (const f of fields) clocks[f] = fieldClock(before, f);
      const changed = fields.filter((f) => !same(rec[f], before[f]) || (force && force.includes(f)));
      const at = {}, base = {};
      for (const f of fields) {
        const c = clocks[f];
        if (changed.includes(f)) { at[f] = t; base[f] = c.at; } else { at[f] = c.at; if (c.base != null) base[f] = c.base; }
      }
      writeClocks(rec, fields, at, base, t);
      /* An edit of a field settles any disagreement filed about it. */
      if (rec.conflicts) for (const f of changed) delete rec.conflicts[f];
      if (rec.conflicts && !Object.keys(rec.conflicts).length) delete rec.conflicts;
    }
    /* "Keep this value": the merchant confirms the field as it stands, which is an
       edit of it at t and settles its review on every device. */
    function settleField(rec, f, fields, t) {
      touchFields(rec, JSON.parse(JSON.stringify(rec)), fields, t, [f]);
    }
    function writeClocks(rec, fields, at, base, meta) {
      let rest = Infinity;
      for (const f of fields) rest = Math.min(rest, at[f]);
      if (!isFinite(rest)) rest = meta;
      const fieldAt = {}, fieldBase = {};
      for (const f of fields) {
        if (at[f] > rest) { fieldAt[f] = at[f]; if (base[f] != null) fieldBase[f] = base[f]; }
      }
      rec.metaAt = meta;
      rec.fieldRest = rest;
      rec.fieldAt = fieldAt;
      rec.fieldBase = fieldBase;
      rec.fieldMeta = meta;
    }
    /* Merge their copy of one record into ours, field by field. Returns which side
       holds something the other lacks. */
    function mergeRecord(kept, e, fields, reviewed) {
      const r = { mine: false, theirs: false };
      const legacy = !current(kept) && !current(e);
      const mineMeta = +kept.metaAt || 0, theirMeta = +e.metaAt || 0;
      if (legacy) {
        /* Neither side knows per-field clocks: the record is one edit, as before. */
        if (theirMeta > mineMeta) {
          fields.forEach((f) => { if (e[f] === undefined) delete kept[f]; else kept[f] = e[f]; });
          kept.metaAt = e.metaAt;
          r.theirs = true;
        } else if (mineMeta > theirMeta) r.mine = true;
        return r;
      }
      const at = {}, base = {};
      /* One filed value per field, chosen the same way on every device: the
         latest kept edit, then the latest other edit, then the value itself. */
      const filed = {};
      const file = (f, c) => {
        const b = filed[f];
        const order = (x) => [+x.keptAt || 0, +x.otherAt || 0, JSON.stringify(x.other === undefined ? null : x.other)];
        if (!b) { filed[f] = c; return; }
        const [ka, oa, va] = order(c), [kb, ob, vb] = order(b);
        if (ka > kb || (ka === kb && (oa > ob || (oa === ob && va > vb)))) filed[f] = c;
      };
      for (const side of [e.conflicts || {}, kept.conflicts || {}]) for (const f of Object.keys(side)) file(f, side[f]);
      for (const f of fields) {
        const m = fieldClock(kept, f), t = fieldClock(e, f);
        const differ = !same(kept[f], e[f]);
        if (t.at > m.at) {
          /* Theirs is later. Ours was a concurrent edit if theirs started from a
             value older than ours. */
          if (differ && reviewed.includes(f) && t.base != null && m.base != null && t.base < m.at) {
            file(f, { other: kept[f] === undefined ? null : kept[f], otherAt: m.at, keptAt: t.at });
          }
          if (e[f] === undefined) delete kept[f]; else kept[f] = e[f];
          at[f] = t.at; if (t.base != null) base[f] = t.base;
          r.theirs = true;
        } else {
          if (m.at > t.at) {
            if (differ && reviewed.includes(f) && m.base != null && t.base != null && m.base < t.at) {
              file(f, { other: e[f] === undefined ? null : e[f], otherAt: t.at, keptAt: m.at });
            }
            r.mine = true;
          }
          at[f] = m.at; if (m.base != null) base[f] = m.base;
        }
      }
      writeClocks(kept, fields, at, base, Math.max(mineMeta, theirMeta));
      /* A disagreement stays filed until the field is edited after it. */
      const conflicts = {};
      Object.keys(filed).filter((f) => fields.includes(f) && fieldClock(kept, f).at <= (+filed[f].keptAt || 0))
        .sort((a, b) => (+filed[b].keptAt || 0) - (+filed[a].keptAt || 0)).slice(0, CONFLICTS_MAX)
        .forEach((f) => { conflicts[f] = filed[f]; });
      const before = JSON.stringify(kept.conflicts || {});
      if (Object.keys(conflicts).length) kept.conflicts = conflicts; else delete kept.conflicts;
      if (before !== JSON.stringify(kept.conflicts || {})) {
        if (!same(kept.conflicts || {}, e.conflicts || {})) r.mine = true;
        if (!same(kept.conflicts || {}, JSON.parse(before))) r.theirs = true;
      }
      return r;
    }

    function mergeDocs(mine, theirs, time) {
      const ahead = { mine: false, theirs: false };
      /* Tout ce que l'autre côté porte a été VU, y compris ce que la fusion va
         écarter : le prochain geste d'ici se datera au-dessus. */

      /* Les suppressions des deux côtés, réunies : celle que l'autre appareil a
         faite compte autant que la nôtre. */
      const gone = pruneTombs(Object.assign(
        Object.create(null), (theirs && theirs.removed) || {}, (mine && mine.removed) || {}
      ), time);
      /* Une suppression que nous portons et qu'ils n'ont pas est exactement ce
         qu'il faut leur transmettre — sans ce test, un pull « propre » la garderait
         pour lui et l'article resterait vivant sur l'autre comptoir. */
      Object.keys(gone).forEach((id) => {
        if (!((theirs && theirs.removed) || {})[id]) ahead.mine = true;
      });
      const out = {
        v: 1, categories: [], products: [], variants: [],
        seq: Math.max(+(mine && mine.seq) || 0, +(theirs && theirs.seq) || 0),
        removed: gone,
      };
      ['categories', 'products', 'variants'].forEach((k) => {
        const seen = Object.create(null);
        const list = [];
        /* Ce que l'autre côté connaît déjà. Sert uniquement à savoir si NOUS
           portons du neuf — sans quoi pull() ne peut pas décider s'il a quelque
           chose à remonter. */
        const theirIds = Object.create(null);
        ((theirs && theirs[k]) || []).forEach((e) => { if (e && e.id) theirIds[e.id] = 1; });
        const take = (e) => {
          if (!e || !e.id) return;
          if (gone[e.id]) return;                     // supprimé ici ou là-bas
          if (!seen[e.id]) { seen[e.id] = e; list.push(e); ahead.theirs = true; return; }
          /* Connu des deux côtés. L'enregistrement local est gardé — le nom, le
             prix, la couleur, les codes-barres sont de l'ÉDITION, et la dernière
             main qui a tapé est devant l'écran.
             Le SOCLE, lui, n'est pas de l'édition : c'est un comptage. Le plus
             récent des deux gagne, parce qu'un inventaire physique fait ce matin
             n'a pas à céder devant un chiffre d'hier. Les MOUVEMENTS ne sont
             arbitrés nulle part ici : ils sont réunis plus bas, tous. */
          const kept = seen[e.id];
          const note = (r) => { if (r.theirs) ahead.theirs = true; if (r.mine) ahead.mine = true; };
          if (k === 'categories') {
            note(mergeRecord(kept, e, CATEGORY_FIELDS, REVIEWED_FIELDS.categories));
            return;
          }
          if (k === 'products') {
            /* Media is edited on the dashboard, consumed on the caisse: a media clock
               (`mediaAt`) carries upload, replacement and removal; with no clock, a real
               URL beats a blank. ⚠ PHOTO_RULE (functions/api/_rules-photos.js): photos 2 to 5
               (`extraPhotos`, online shop only) travel WITH `photo`, or they are lost. */
            const mineAt = +kept.mediaAt || 0, extraOf = (r) => (Array.isArray(r.extraPhotos) ? r.extraPhotos : []).join('\n');
            const theirAt = +e.mediaAt || 0;
            const mineMedia = !!(kept.photo || kept.video);
            const theirMedia = !!(e.photo || e.video);
            const differs = String(kept.photo || '') !== String(e.photo || '')
              || String(kept.video || '') !== String(e.video || '')
              || extraOf(kept) !== extraOf(e);
            note(mergeRecord(kept, e, PRODUCT_FIELDS, REVIEWED_FIELDS.products));
            if (theirAt > mineAt || (!mineAt && !theirAt && !mineMedia && theirMedia)) {
              kept.photo = String(e.photo || '');
              kept.video = String(e.video || '');
              if (Array.isArray(e.extraPhotos) && e.extraPhotos.length) kept.extraPhotos = e.extraPhotos.slice(0, 4); else delete kept.extraPhotos;
              if (theirAt) kept.mediaAt = theirAt;
              ahead.theirs = true;
            } else if (differs && (mineAt > theirAt || mineMedia)) {
              ahead.mine = true;
            }
            return;
          }
          if (k !== 'variants') return;
          note(mergeRecord(kept, e, VARIANT_FIELDS, REVIEWED_FIELDS.variants));

          /* Barcode additions are a union. Timestamped removals cross devices and
             beat older additions, so scanning a label on one till cannot be undone
             by a stale copy from another. */
          const removed = Object.assign({}, kept.barcodeRemoved || {});
          Object.keys(e.barcodeRemoved || {}).forEach((code) => {
            removed[code] = Math.max(+removed[code] || 0, +e.barcodeRemoved[code] || 0);
          });
          const codes = Object.create(null);
          ;(kept.barcodes || []).concat(e.barcodes || []).forEach((b) => {
            if (!b || !b.code) return;
            const prior = codes[b.code];
            if (!prior || (+b.at || 0) > (+prior.at || 0)) codes[b.code] = Object.assign({}, b);
          });
          const mergedCodes = Object.keys(codes).map((code) => codes[code])
            .filter((b) => (+removed[b.code] || 0) < (+b.at || 0) || (!(+removed[b.code] || 0) && !b.at));
          if (JSON.stringify(mergedCodes) !== JSON.stringify(kept.barcodes || [])) ahead.theirs = true;
          kept.barcodes = mergedCodes;
          kept.barcodeRemoved = removed;

          if (baseAtOf(e) > baseAtOf(kept)) {
            kept.base = baseOf(e);
            kept.baseAt = baseAtOf(e);
            ahead.theirs = true;
          } else if (baseAtOf(kept) > baseAtOf(e)) { ahead.mine = true; }
        };
        /* Deux passes, pour que la seconde puisse RETROUVER l'enregistrement gardé
           et non seulement savoir qu'il existe. */
        ((mine && mine[k]) || []).forEach((e) => {
          if (!e || !e.id || gone[e.id] || seen[e.id]) return;
          seen[e.id] = e;
          list.push(e);
          if (!theirIds[e.id]) ahead.mine = true;   // créé ici, inconnu là-bas
        });
        ((theirs && theirs[k]) || []).forEach(take);
        out[k] = list;
      });

      /* ── LES MOUVEMENTS : UNE UNION, PAS UN ARBITRAGE ────────────────────────
         C'est ici que deux ventes simultanées s'additionnent enfin. Chaque
         mouvement porte un id unique par appareil ; réunir les deux journaux par
         id garde donc les deux ventes, et recevoir deux fois le même mouvement ne
         le compte qu'une fois. Rien à départager : un événement qui a eu lieu a
         eu lieu. */
      const byMove = Object.create(null);
      const theirMove = Object.create(null);
      ((theirs && theirs.moves) || []).forEach((m) => { if (m && m.id) theirMove[m.id] = m; });
      ((mine && mine.moves) || []).forEach((m) => {
        if (!m || !m.id) return;
        byMove[m.id] = m;
        if (!theirMove[m.id]) ahead.mine = true;   // une vente d'ici qu'ils ignorent
      });
      Object.keys(theirMove).forEach((id) => {
        if (!byMove[id]) { byMove[id] = theirMove[id]; ahead.theirs = true; }
        else if (byMove[id].why === 'reserve' && theirMove[id].why === 'vente') {
          byMove[id] = theirMove[id]; ahead.theirs = true;
        }
      });
      out.moves = Object.keys(byMove).map((id) => byMove[id])
        .filter((m) => !gone[m.vid]);   // les mouvements d'un article supprimé s'en vont avec lui

      // Une déclinaison dont le produit a été supprimé des deux côtés n'a plus de
      // parent : elle deviendrait un article fantôme, invendable et invisible.
      const alive = Object.create(null);
      out.products.forEach((p) => { alive[p.id] = 1; });
      out.variants = out.variants.filter((v) => alive[v.productId]);

      /* Un code-barres n'a qu'UN propriétaire. Deux appareils hors ligne peuvent
         attacher le même code à deux déclinaisons ; en ligne, la seconde aurait été
         refusée (attachBarcode : « doublon »). L'union ci-dessus les gardait toutes
         les deux, et le scan vendait celle qui venait en premier dans le tableau,
         pas la même d'un appareil à l'autre. La fusion rend maintenant la même
         réponse partout : la première attribution (plus ancien `at`, puis l'id)
         garde le code ; les autres le perdent par une suppression datée, qui
         voyage comme toute suppression. */
      const owners = Object.create(null);
      for (const v of out.variants) {
        for (const b of v.barcodes || []) {
          if (!b || !b.code) continue;
          const at = +b.at || 0, id = String(v.id), prev = owners[b.code];
          if (!prev || at < prev.at || (at === prev.at && id < prev.id)) owners[b.code] = { at, id };
        }
      }
      for (const v of out.variants) {
        const lost = (v.barcodes || []).filter((b) => b && b.code && owners[b.code].id !== String(v.id));
        if (!lost.length) continue;
        v.barcodes = v.barcodes.filter((b) => !lost.includes(b));
        v.barcodeRemoved = Object.assign({}, v.barcodeRemoved || {});
        lost.forEach((b) => { v.barcodeRemoved[b.code] = Math.max(+v.barcodeRemoved[b.code] || 0, +b.at || 0, 1); });
        if (lost.some((b) => b.primary) && v.barcodes.length && !v.barcodes.some((b) => b.primary)) v.barcodes[0].primary = true;
        ahead.mine = true; ahead.theirs = true;
      }

      /* Replier le vieux, puis recalculer : le stock affiché est TOUJOURS le socle
         plus les mouvements postérieurs, jamais un nombre qu'on se serait
         transmis. C'est ce qui rend la fusion reproductible — deux appareils
         partis des mêmes deux journaux arrivent au même stock. */
      compactForWrite(out);
      for (const v of out.variants) {
        if (v.base == null) { v.base = baseOf(v); v.baseAt = baseAtOf(v); }
      }
      materialize(out);
      return { doc: out, ahead };
    }
    return { MOVE_MAX, materialize, compactForWrite, CATEGORY_FIELDS, PRODUCT_FIELDS, VARIANT_FIELDS, REVIEWED_FIELDS, fieldClock, touchFields, settleField, mergeRecord, mergeDocs };
  })();
  /* GENERATED SHARED KiwiCatalogRules END */
  var MOVE_MAX = KiwiCatalogRules.MOVE_MAX;

  /* L'appareil, pour que deux mouvements nés à la même milliseconde sur deux
     comptoirs ne portent jamais le même id — c'est tout ce qui empêche l'union
     de prendre deux ventes pour une. */
  var DEV = null;
  function devId() {
    if (DEV) return DEV;
    try {
      DEV = localStorage.getItem('kiwiCatalogDev');
      if (!DEV) {
        DEV = Math.random().toString(36).slice(2, 8);
        localStorage.setItem('kiwiCatalogDev', DEV);
      }
    } catch (e) { DEV = DEV || Math.random().toString(36).slice(2, 8); }
    return DEV;
  }
  var moveSeq = 0;
  function moveId() {
    /* devId is shared by every tab through localStorage, while moveSeq is local
       to one page. Add entropy so two tabs moving stock in the same millisecond
       cannot generate the same id and make the merge discard one real sale. */
    moveSeq++;
    var random = '';
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var bytes = new Uint32Array(2); window.crypto.getRandomValues(bytes);
        random = bytes[0].toString(36) + bytes[1].toString(36);
      }
    } catch (e) {}
    if (!random) random = Math.random().toString(36).slice(2, 10);
    return devId() + '-' + Date.now().toString(36) + '-' + moveSeq + '-' + random;
  }

  /* ── une horloge qui ne rend jamais deux fois le même instant ─────────────
     La règle de fusion est stricte : un mouvement ne compte que s'il est
     POSTÉRIEUR au socle. Or créer une déclinaison puis la vendre peut tomber
     dans la même milliseconde — au comptoir avec une douchette, ce n'est pas
     une hypothèse d'école. Le mouvement était alors réputé antérieur au socle,
     donc ignoré : la vente disparaissait sans un mot. Un compteur monotone
     suffit à rendre l'ordre des écritures locales indiscutable. */
  /* Et une horloge qui n'écrit jamais SOUS ce qu'elle a déjà vu (horloge
     hybride). La fusion arbitre l'édition (`metaAt`, `mediaAt`), le comptage
     (`baseAt`) et la frontière des mouvements par ces instants ; pris tels quels
     sur l'horloge de l'appareil, un comptoir en retard de trois heures datait
     son inventaire physique SOUS les ventes qu'il venait de recevoir d'un poste
     à l'heure : la fusion recomptait ces ventes par-dessus son comptage, et sa
     correction de fiche cédait devant celle qu'il venait de lire. Chaque
     instant rendu ici est donc au moins le plus grand instant connu + 1 : tout
     ce que porte le document chargé (relu au démarrage, adopté d'un autre
     onglet ou du serveur) et tout ce que mergeDocs a reçu de l'autre côté. Un
     geste fait APRÈS avoir vu celui d'un autre appareil passe après lui, quelle
     que soit l'heure affichée. Les champs restent des nombres : un document
     d'avant se fusionne comme avant.
     Garde-fou : un instant vu qui n'est pas un nombre fini, ou qui dépasse de
     plus de 24 h l'heure de cet appareil (un poste réglé en 2099, un document
     abîmé), ne fait PAS avancer l'horloge ; sinon un seul appareil faux
     entraînait tous les comptoirs dans son futur, pour toujours. La fiche reste
     dans les données et la fusion l'arbitre comme avant. */
  var lastNow = 0;
  var seenDoc = null;
  var CLOCK_AHEAD = 24 * 3600 * 1000;
  function observe(t) { t = +t; if (t > lastNow && isFinite(t) && t <= Date.now() + CLOCK_AHEAD) lastNow = t; }
  function observeDoc(doc) {
    if (!doc || typeof doc !== 'object') return;
    var at = function (x) { observe(x); };
    ['categories', 'products', 'variants'].forEach(function (k) {
      (Array.isArray(doc[k]) ? doc[k] : []).forEach(function (e) {
        if (!e) return;
        at(e.metaAt); at(e.mediaAt); at(e.baseAt); at(e.stockAt);
        (Array.isArray(e.barcodes) ? e.barcodes : []).forEach(function (b) { if (b) at(b.at); });
        var rm = e.barcodeRemoved;
        if (rm && typeof rm === 'object') Object.keys(rm).forEach(function (c) { at(rm[c]); });
      });
    });
    (Array.isArray(doc.moves) ? doc.moves : []).forEach(function (m) { if (m) at(m.at); });
    var gone = doc.removed;
    if (gone && typeof gone === 'object') Object.keys(gone).forEach(function (id) { at(gone[id]); });
  }
  function now() {
    /* Un document qui vient d'être posé (chargement, autre onglet, serveur) :
       ses instants comptent comme vus. Relu une fois par document, pas à
       chaque écriture : un import de mille lignes ne le parcourt pas mille fois. */
    if (core.db && core.db !== seenDoc) { seenDoc = core.db; observeDoc(core.db); }
    var t = Date.now();
    if (t <= lastNow && isFinite(lastNow) && lastNow <= t + CLOCK_AHEAD) t = lastNow + 1;
    lastNow = t;
    return t;
  }

  /* Le socle d'une déclinaison, tolérant des deux formes antérieures : un
     document d'avant ce modèle n'a pas de `base` (son `stock` EST son socle) et
     peut ne porter qu'un `stockAt`. Sans cette lecture-là, la première fusion
     après déploiement remettrait tout le monde à zéro. */
  function baseOf(v) { return v && v.base != null ? (+v.base || 0) : Math.max(0, +(v && v.stock) || 0); }
  function baseAtOf(v) { return +(v && (v.baseAt || v.stockAt)) || 0; }

  /* stock = socle + tout ce qui s'est passé DEPUIS le socle. */
  function materialize(doc, vid) {
    var vs = (doc.variants || []).filter(function (v) { return v && (!vid || v.id === vid); });
    if (!vs.length) return;
    var by = Object.create(null);
    vs.forEach(function (v) { by[v.id] = { v: v, n: baseOf(v), at: baseAtOf(v) }; });
    (doc.moves || []).forEach(function (m) {
      var slot = m && by[m.vid];
      if (!slot) return;
      if ((+m.at || 0) <= slot.at) return;      // antérieur au comptage : replié
      slot.n += (+m.d || 0);
    });
    Object.keys(by).forEach(function (id) {
      var s = by[id];
      /* Le socle n'est PAS recalculé ici — seul un comptage (setAbsolute) ou une
         compaction le déplace. On ne fait que normaliser une déclinaison d'avant
         ce modèle, pour qu'elle cesse d'être ambiguë. */
      if (s.v.base == null) { s.v.base = baseOf(s.v); s.v.baseAt = s.at; }
      Object.defineProperty(s.v, 'ledgerStock', { value: Math.round(s.n), writable: true, configurable: true, enumerable: false }); s.v.stock = Math.max(0, s.v.ledgerStock);
    });
  }

  /* ── LE JOURNAL, S'IL Y EN A UN ────────────────────────────────────────────
   * Le stock d'une boutique bouge par une dizaine de chemins : la caisse, un
   * import CSV, un comptage, un ±1 sur une fiche, une fusion. Demander à chacun
   * d'écrire aussi son mouvement au registre durable, c'est se garantir qu'un
   * chemin oublié fera bouger le stock sans laisser de trace — et c'est
   * exactement ce qu'il ne faut pas.
   * On prévient donc ICI, au seul endroit par lequel un stock change vraiment.
   * Le journal est OPTIONNEL : tant que personne ne le pose (assets/maison-stock-
   * movements.js le fait pour « maison » et « boutique »), rien ne change pour les
   * autres métiers. Et il ne rend jamais la main au catalogue : ce qu'il écrit,
   * il l'écrit ailleurs. */
  function journal(entry) {
    var J = typeof window !== 'undefined' && window.KiwiStockJournal;
    if (!J || typeof J.record !== 'function') return;
    try { J.record(entry); } catch (_) {} }
  journal.gather = function (on) { try { window.KiwiStockJournal.gather(on); } catch (_) {} };   // batch() : un geste groupé écrit ses lignes d'un coup

  /* Un geste qui AFFIRME un état : comptage physique, saisie directe, création.
     Il repose le socle et rend caducs les mouvements d'avant. */
  function setAbsolute(v, n, why) {
    if (!v) return v;
    var was = Math.round(+(v.ledgerStock != null ? v.ledgerStock : v.stock) || 0);
    v.base = n | 0;   // un compte peut être sous zéro : -1 se lit -1 (owner, 23/11/2026)
    v.baseAt = now();
    Object.defineProperty(v, 'ledgerStock', { value: v.base, writable: true, configurable: true, enumerable: false });
    v.stock = Math.max(0, v.base);
    /* Poser un état EST un mouvement, même si l'arithmétique du catalogue ne le
       range pas dans `moves` : quelqu'un a déclaré que le compte n'était pas le
       bon. Sans cette ligne, un comptage physique restait le seul geste capable
       de changer un stock sans rien raconter. */
    if (v.base !== was) {
      journal({
        id: 'abs-' + v.id + '-' + v.baseAt, variant: v, at: v.baseAt,
        delta: v.base - was, before: was, after: v.base, why: why || 'comptage',
      });
    }
    /* Les mouvements de cette déclinaison antérieurs au comptage ne servent
       plus à rien ici — la règle de fusion les ignore déjà, autant ne pas les
       traîner. Ceux des AUTRES déclinaisons ne bougent pas. */
    if (Array.isArray(core.db.moves)) {
      core.db.moves = core.db.moves.filter(function (m) { return !m || m.vid !== v.id || (+m.at || 0) > v.baseAt; });
    }
    return v;
  }

  const held = (v) => Math.round(+(v.ledgerStock ?? v.stock) || 0);   // le vrai compte, sous zéro compris. move() RACONTE un événement : vente, retour, réception, ±1
  function move(v, d, why, extra) {
    if (!v || !(d = d | 0)) return v;
    if (!Array.isArray(core.db.moves)) core.db.moves = [];
    const entry = { id: moveId(), vid: v.id, d: d, at: now(), why: String(why || 'ajust').slice(0, 16) };
    if (extra && typeof extra === 'object') {
      if (extra.actor) entry.actor = String(extra.actor).slice(0, 64);
      if (extra.ref) entry.ref = String(extra.ref).slice(0, 64);
    }
    const before = held(v);
    core.db.moves.push(entry);
    materialize(core.db, v.id);
    journal({
      id: entry.id, variant: v, at: entry.at, delta: d,
      before: before, after: held(v),
      why: entry.why, actor: entry.actor || '', ref: entry.ref || '', note: (extra && extra.note) || '', supplier: (extra && extra.supplier) || '', until: (extra && +extra.until) || 0,
    });
    return v;
  }

  /* Replie selon le plafond serveur, en protégeant les réservations. Rien n'est
     perdu : un mouvement replié a été ADDITIONNÉ au socle avant d'être retiré. */
  const compact = KiwiCatalogRules.compactForWrite;

  /* ── une suppression est un FAIT, pas un vide ──────────────────────────────
     On note l'id et l'instant. Rien ne relit cette carte en local (le tableau
     est déjà filtré) : elle n'existe que pour la fusion, et c'est précisément
     là qu'elle manquait. Bornée à 180 jours — au-delà, l'autre appareil a
     forcément resynchronisé, et une carte qui ne se vide jamais finit par peser
     plus lourd que le catalogue. */
  function tomb(ids) {
    if (!core.db.removed) core.db.removed = {};
    var t = now(), gone = new Set(Array.isArray(ids) ? ids : [ids]);   // une taille supprimée emporte ses pièces : sa ligne le dit
    gone.forEach(function (id) { if (id) core.db.removed[id] = t; }); core.db.variants.forEach(function (v) { if (gone.has(v.id) && held(v)) journal({ id: 'del-' + v.id, variant: v, at: t, delta: -held(v), before: held(v), after: 0, why: 'retrait' }); });
  }

  /* Ce que la dernière fusion a appris, et de qui. `mine` vrai = nous portons
     quelque chose que le serveur n'a pas, donc il faut remonter. `theirs` vrai =
     nous venons d'apprendre quelque chose. Lu par pull() pour ne PAS republier un
     document auquel nous n'avons rien ajouté — voir la note là-bas. */
  var ahead = { mine: false, theirs: false };

  function mergeDocs(mine, theirs) {
    observeDoc(mine); observeDoc(theirs);
    const result = KiwiCatalogRules.mergeDocs(mine, theirs, Date.now());
    ahead = result.ahead;
    materialize(result.doc); return result.doc;
  }

  /* Stamp an edit field by field (see KiwiCatalogRules.touchFields): `before`
     is a copy of the record taken before the edit. */
  const FIELDS = { categories: KiwiCatalogRules.CATEGORY_FIELDS, products: KiwiCatalogRules.PRODUCT_FIELDS, variants: KiwiCatalogRules.VARIANT_FIELDS };
  function touch(kind, rec, before) {
    const t = now();
    KiwiCatalogRules.touchFields(rec, before, FIELDS[kind], t);
    return t;
  }
  function snap(rec) { return JSON.parse(JSON.stringify(rec || {})); }

  return {
    MOVE_MAX, now, baseAtOf, materialize, journal, setAbsolute, move, compact, tomb, mergeDocs, touch, snap,
    get ahead() { return ahead; },
  };
};

/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · BOUTIQUE CATALOG · les échanges avec le serveur et l'export
 * ---------------------------------------------------------------------------
 * Une partie de window.KiwiBoutiqueCatalog (assets/boutique-catalog.js), sortie
 * du fichier principal telle quelle :
 *   · sync : la copie serveur (/api/catalog), les réservations de stock d'un
 *     encaissement, le stock des autres établissements (/api/stock/lookup) et
 *     les réveils (retour sur l'onglet, retour du réseau, fermeture de page) ;
 *   · csv : l'export du catalogue.
 *
 * Cette moitié ne fait que DÉCLARER deux fabriques ; c'est boutique-catalog.js
 * qui les appelle, chacune à l'endroit où ce code se trouvait, avec l'état
 * qu'il possède (`core.db`, `core.VENUE`) et le journal (la fabrique `ledger`
 * ci-dessus).
 * ═══════════════════════════════════════════════════════════════════════════ */
window.__kiwiBoutiqueCatalogParts = window.__kiwiBoutiqueCatalogParts || {};
window.__kiwiBoutiqueCatalogParts.sync = function (core, ledger) {
  'use strict';
  const { DEMO_VENUE, load, persist, notify, dropIndex, migrate, commit, varById } = core;
  const { mergeDocs, materialize, journal, now, baseAtOf } = ledger;

  /* ═════════════════ LE FILET — une copie serveur sur laquelle retomber ══════
   * Jusqu'ici ce catalogue ne vivait QUE dans le localStorage du navigateur qui
   * l'avait saisi. Une fenêtre privée fermée, un deuxième appareil, un cache
   * vidé, et l'inventaire n'existait plus nulle part : rien n'en gardait copie.
   * Un commerçant ne peut pas ressaisir son stock à chaque fois qu'il change de
   * navigateur — ce n'est pas un réglage d'affichage, c'est son magasin.
   *
   * Le stock est donc miroité vers /api/catalog, qui n'est lisible qu'en
   * prouvant son identité sur CE magasin (session du compte, caisse appairée ou
   * opérateur — jamais public, contrairement à /api/menu). Le tableau de bord et
   * la caisse écrivent déjà sous le même slug de boutique : ils tombent
   * naturellement sur le même document.
   *
   * Trois règles, dans cet ordre de priorité :
   *
   *  1. NE JAMAIS PERDRE DE STOCK. Toute panne — hors ligne, 500, table pas
   *     encore migrée, session expirée — est avalée : la copie locale reste la
   *     vérité de travail et la remontée est retentée au prochain enregistrement.
   *     La caisse continue de vendre dans un sous-sol sans réseau.
   *  2. NE JAMAIS ÉCRASER L'AUTRE APPAREIL. On envoie la révision sur laquelle on
   *     s'est basé ; si le serveur a bougé entre-temps il refuse (409) et renvoie
   *     sa copie. On fusionne et on repropose.
   *  3. NE JAMAIS POUSSER AVANT D'AVOIR LU. Un navigateur neuf a un catalogue
   *     vide ; s'il poussait en premier il effacerait le vrai stock.
   *
   * Fusion : union par id, plus deux arbitrages qui manquaient et qui ont coûté
   * cher à un vrai commerçant le 30/07/2026 — son stock revenait indéfiniment à
   * 4 078 unités quoi qu'il vende ou supprime.
   *
   *  · UNE SUPPRESSION EST UN FAIT, PAS UN VIDE. « Union par id, rien ne
   *    disparaît jamais » paraît prudent sur un inventaire, et c'est faux : une
   *    ABSENCE ne se distingue pas d'une IGNORANCE. L'appareil qui supprime un
   *    article se retrouve simplement à ne plus l'avoir, la copie serveur l'a
   *    encore, la fusion le rend — puis le repousse au serveur. La suppression
   *    n'était pas perdue, elle était ANNULÉE, et le geste ne pouvait pas
   *    aboutir un seul jour. D'où `removed` : la carte des ids supprimés, avec
   *    l'instant. Les ids ne sont jamais réattribués (nextId monte), donc un id
   *    marqué supprimé est supprimé, des deux côtés.
   *
   *  · LE COMPTE LE PLUS RÉCENT GAGNE, PAS LE COMPTE LOCAL. « cet appareil
   *    d'abord » se juge depuis chaque appareil : la caisse vend, son compte
   *    baisse ; l'onglet tableau de bord resté ouvert garde l'ancien, et quand
   *    c'est LUI qui pousse, c'est l'ancien qui gagne. Les deux se renvoyaient
   *    le même document (révision 165 en production, pour un catalogue de 41
   *    déclinaisons) et le stock ne bougeait plus. Chaque écriture de quantité
   *    horodate donc `stockAt`, et la fusion prend la plus récente des deux.
   *    Un document d'avant ce correctif n'a pas d'horodatage : il compte pour le
   *    plus ancien, donc la première vente qui suit le remet dans le vrai.
   *
   * Le reste des champs (nom, prix, couleur, codes-barres) suit toujours l'appareil
   * local : c'est de l'édition, pas du comptage, et la dernière main qui a tapé
   * est là, devant l'écran. */
  const REV_KEY = (slug) => 'kiwiCatalogRev:v1:' + slug;
  const DIRTY_KEY = (slug) => 'kiwiCatalogDirty:v1:' + slug;
  /* `dirty` : ce navigateur porte une écriture que le serveur n'a pas encore
     acceptée. Posé par commit() (toute mutation locale passe par là), levé
     seulement quand le serveur a dit oui. C'est ce drapeau, avec `ahead.mine`,
     qui empêche un appareil sans rien à dire de republier en boucle. */
  const cloud = { rev: 0, read: Object.create(null), timer: null, busy: false, again: false, tries: 0, last: 0, dirty: false };

  // La démo (Maison Mansour) ne quitte jamais ce navigateur : elle est semée
  // localement et n'appartient à aucun compte.
  function cloudOn() {
    try {
      if (!core.VENUE || core.VENUE === DEMO_VENUE) return false;
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return true;
      /* Une caisse APPAIRÉE est un appareil réel, même sans session du
         propriétaire. KiwiEnv ne voit que la session/le domaine : sur la
         tablette du magasin il répondait donc faux, cloudBind() ne lisait
         jamais /api/catalog, et le stock restait celui d'un vieux localStorage
         pendant que le dashboard et God mode affichaient la copie serveur.

         On n'ouvre que LE magasin lié à ce terminal. Le serveur revérifie le
         cookie httpOnly kiwi_till dans /api/catalog ; ce test client décide
         seulement s'il faut tenter la synchro, il n'accorde aucun accès. */
      const pairedMerchant = window.KiwiPlatform?.pairedMerchant?.() || (JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null') || {}).merchant;
      return !!(pairedMerchant && String(pairedMerchant) === String(core.VENUE));
    } catch (e) { return false; }
  }
  function readRev(slug) {
    try { return parseInt(localStorage.getItem(REV_KEY(slug)) || '0', 10) || 0; } catch (e) { return 0; }
  }
  /* « Copie locale = révision N » ne se note que si la copie a pris (sinon pull() la croit à jour : Vogue, 91 articles au lieu de 2 948). */
  function writeRev(slug, rev) { try { if (core.kept === false) localStorage.removeItem(REV_KEY(slug)); else localStorage.setItem(REV_KEY(slug), String(rev || 0)); } catch (e) {} }
  function dirtyToken(slug) {
    try { return localStorage.getItem(DIRTY_KEY(slug)); } catch (e) { return null; }
  }
  function markCatalogDirty() {
    cloud.dirty = true;
    try {
      const token = Date.now().toString(36) + ':' + Math.random().toString(36).slice(2);
      localStorage.setItem(DIRTY_KEY(core.VENUE), token);
      return token;
    } catch (e) { return null; }
  }
  function clearCatalogDirty(slug, token) {
    try {
      if (!token || localStorage.getItem(DIRTY_KEY(slug)) === token) {
        localStorage.removeItem(DIRTY_KEY(slug));
      }
    } catch (e) {}
    cloud.dirty = !!dirtyToken(slug);
  }

  /* Le compteur d'EAN-13 maison vit dans UNE clé locale (assets/barcode.js). Un
   * deuxième appareil qui reçoit le catalogue du premier démarre à zéro et
   * rééditerait exactement les mêmes codes — deux articles différents sous le
   * même code-barres, que la douchette ne pourrait plus départager. On remonte
   * donc le compteur au-dessus du plus grand code maison déjà présent. */
  function healSeq() {
    try {
      let max = 0;
      (core.db.variants || []).forEach((v) => ((v && v.barcodes) || []).forEach((b) => {
        const m = /^20(\d{10})\d$/.exec(String((b && b.code) || ''));
        if (m) { const n = parseInt(m[1], 10); if (n > max) max = n; }
      }));
      if (!max) return;
      // barcode.js lit une clé fixe ; pages-pro.js en reporte une par magasin.
      // On remonte les deux, sinon le compteur repart selon la surface ouverte.
      ['kiwiBarcodeSeq:maisonMansour', 'kiwiBarcodeSeq:' + core.VENUE].forEach((K) => {
        const cur = parseInt(localStorage.getItem(K) || '0', 10) || 0;
        if (max > cur) localStorage.setItem(K, String(max));
      });
    } catch (e) {}
  }

  /* Lit la copie serveur et la réconcilie avec la locale. `first` = tout premier
   * contact pour ce magasin : c'est le seul cas où un catalogue local vide est
   * remplacé en bloc (le navigateur neuf adopte le magasin). Ensuite on fusionne
   * toujours, pour ne pas jeter ce qui vient d'être saisi ici. */
  function pull(first) {
    const slug = core.VENUE;
    if (!cloudOn()) return Promise.resolve(false);   // `have` : le serveur répond « same » sans les 2,8 Mo quand rien n'a bougé (Vogue, 4 déc. 2026)
    const have = (!first && !core.partial && core.db && core.db.products && core.db.products.length) ? readRev(slug) : 0;
    return import('./request-deadline.mjs').then((net) => net.deadlineFetch('/api/catalog?merchant=' + encodeURIComponent(slug) + (have > 0 ? '&have=' + have : ''), {
      headers: { Accept: 'application/json' },
    }))
      .then((r) => (r && r.ok ? r.json() : null))
      .then((res) => {
        // Le commerçant a changé de magasin pendant l'aller-retour : cette
        // réponse concerne l'inventaire d'une autre boutique, on la jette.
        const same = !!(res && res.same === true && have > 0 && res.rev === have);
        if (slug !== core.VENUE) return false; if (!res || !Number.isInteger(res.rev) || res.rev < 0 || !(same || res.data === null || (res.data && Array.isArray(res.data.products) && Array.isArray(res.data.variants) && Array.isArray(res.data.categories)))) throw new Error('catalog-read');
        /* Only a valid server document satisfies "read before write". A 500 used
           to become `null` but still set cloud.read, licensing the next local
           mutation to overwrite a server copy this browser had never seen. */
        cloud.read[slug] = 1;
        try { if (/^[a-z0-9]{3,8}$/.test(String(res.idTag || ''))) localStorage.setItem('kiwiCatalogIdTag:v1:' + slug, res.idTag); else localStorage.removeItem('kiwiCatalogIdTag:v1:' + slug); } catch (e) {}
        cloud.last = Date.now();
        cloud.dirty = cloud.dirty || !!dirtyToken(slug);
        if (same) { if (readRev(slug) === have && !core.partial) { cloud.rev = have; if (cloud.dirty) schedulePush(0); healSeq(); } return false; }
        const serverRev = +res.rev || 0;
        const theirs = res.data;
        load();
        const mineEmpty = !(core.db.products && core.db.products.length);
        const theirsEmpty = !(theirs && theirs.products && theirs.products.length);

        if (theirsEmpty) {
          // Rien en ligne : c'est ce navigateur qui fait référence.
          cloud.rev = serverRev;
          if (!mineEmpty && !core.partial) schedulePush(0);
          return false;
        }
        cloud.rev = serverRev;
        if (!mineEmpty && readRev(slug) === serverRev && !core.partial) {   // le rayon seul n'est jamais « à jour » (boutique-catalog-shelf.js)
          /* Same revision does not mean "nothing to do" when a prior offline
             push failed. The local movement is still dirty and must leave now
             that the server is reachable again. */
          if (cloud.dirty) schedulePush(0);
          healSeq();
          return false;
        }

        const adopt = first && mineEmpty;
        core.db = adopt ? theirs : mergeDocs(core.db, theirs); materialize(core.db); core.partial = false;
        dropIndex();
        migrate();   // la copie serveur peut venir d'un build antérieur aux familles
        persist(); writeRev(slug, serverRev); healSeq(); notify();
        /* ── NE PAS REPUBLIER CE QU'ON VIENT DE LIRE ──────────────────────────
           On repoussait après CHAQUE fusion, systématiquement. Un appareil qui
           n'avait rien changé republiait donc le document qu'il venait de
           recevoir : le serveur incrémentait sa révision, l'autre appareil
           relisait, refusionnait, republiait à son tour. C'est cette boucle qui
           a porté le document d'un client à la révision 165 pour 41 articles —
           et c'est sous ce bruit que l'écrasement du stock passait inaperçu.
           On ne remonte donc que si nous portons vraiment quelque chose que le
           serveur n'a pas : une vente, une création, une suppression, un
           comptage plus récent. mergeDocs vient de le dire. */
        if (!adopt && (cloud.dirty || ledger.ahead.mine)) schedulePush(0);
        return true;
      })
      .catch(() => false);   // hors ligne → la copie locale reste la vérité
  }

  /* Un refus 413 du serveur (functions/api/catalog.js : « catalog-too-large »
     ou « moves-uncompacted »). Un seul avertissement par borne et par page : la
     remontée suivante retombera sur le même refus tant que rien ne change. */
  const tooLargeSaid = Object.create(null);
  function tooLarge(j) {
    const field = String(j.field || j.error || 'catalog');
    cloud.refused = { error: String(j.error || 'too-large'), field, max: +j.max || 0, count: +j.count || 0 };
    if (tooLargeSaid[field]) return;
    tooLargeSaid[field] = 1;
    let lang = 'fr';
    try { lang = localStorage.getItem('kiwiLang') || (document.documentElement && document.documentElement.lang) || 'fr'; } catch (_) {}
    const L = lang === 'en' ? 1 : lang === 'ar' ? 2 : 0;
    const max = String(+j.max || 0).replace(/\B(?=(\d{3})+(?!\d))/g, L === 1 ? ',' : ' ');
    const what = ({
      products: ['produits', 'products', 'منتج'],
      variants: ['déclinaisons', 'variants', 'متغير'],
      categories: ['catégories', 'categories', 'فئة'],
    }[field] || ['mouvements de stock', 'stock movements', 'حركة مخزون'])[L];
    const title = ['Catalogue non synchronisé', 'Catalogue not synced', 'لم تتم مزامنة الكتالوج'][L];
    const desc = [
      'Plus de ' + max + ' ' + what + ' : le serveur refuse ce catalogue. Tout reste sur cet appareil. Archivez ou supprimez des articles, puis réessayez.',
      'More than ' + max + ' ' + what + ': the server refuses this catalogue. Everything stays on this device. Archive or delete items, then try again.',
      'أكثر من ' + max + ' ' + what + ': الخادم يرفض هذا الكتالوج. تبقى كل البيانات على هذا الجهاز. أرشف بعض المنتجات أو احذفها ثم أعد المحاولة.',
    ][L];
    try { window.Kiwi && window.Kiwi.toast && window.Kiwi.toast(title, { type: 'error', force: true, desc }); } catch (_) {}
    try { window.dispatchEvent && window.dispatchEvent(new CustomEvent('kiwi:catalog-refused', { detail: cloud.refused })); } catch (_) {}
  }

  function schedulePush(delay) {
    if (!cloudOn()) return;
    if (!cloud.dirty || !dirtyToken(core.VENUE)) markCatalogDirty();
    if (cloud.timer) clearTimeout(cloud.timer);
    cloud.timer = setTimeout(pushNow, delay == null ? 900 : delay);
  }

  function pushNow(opts) {
    cloud.timer = null;
    if (!cloudOn()) return;
    const slug = core.VENUE;
    // Règle 3 : jamais pousser avant d'avoir lu, sinon un navigateur neuf efface.
    if (!cloud.read[slug]) { pull(true); return; }
    if (core.partial) { pull(false); return; }   // jamais le rayon seul : il effacerait les épuisés en ligne
    if (cloud.busy) { cloud.again = true; return; }
    const sentDirty = dirtyToken(slug);
    cloud.busy = true;
    const body = JSON.stringify({ merchant: slug, baseRev: cloud.rev, data: core.db }), leaving = !!(opts && opts.keepalive);
    import('./request-deadline.mjs').then((net) => {
      // L'onglet peut se fermer juste après une vente : keepalive laisse la requête partir quand même.
      const plain = () => net.deadlineFetch('/api/catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: leaving });
      // Un supermarché (4,9 Mo) part compressé, sinon il n'arrivait jamais sur une ligne lente (big-body.mjs).
      return leaving || body.length < 200000 ? plain() : import('./big-body.mjs?v=1').then((big) => () => big.postBig(net.deadlineFetch, '/api/catalog', body), () => plain).then((go) => go());
    })
      .then((r) => r.json().then((j) => ({ status: r.status, j })).catch(() => ({ status: r.status, j: null })))
      .then((res) => {
        if (slug !== core.VENUE) return;
        if (res.status === 200 && res.j && res.j.ok) {
          cloud.rev = Math.max(cloud.rev, +res.j.rev || 0);
          writeRev(slug, cloud.rev);
          /* Accepté : plus rien à remonter. Levé ICI et nulle part ailleurs — un
             drapeau baissé sur un envoi refusé perdrait la vente silencieusement. */
          clearCatalogDirty(slug, sentDirty);
          cloud.tries = 0;
          if (cloud.refused) { cloud.refused = null; Object.keys(tooLargeSaid).forEach((k) => { delete tooLargeSaid[k]; }); }
          return;
        }
        // 409 : le serveur a bougé (ou a refusé un envoi vide). Il nous rend sa
        // copie — on fusionne et on repropose, quelques fois au plus pour ne
        // jamais tourner en rond si l'autre appareil écrit en continu.
        if (res.status === 409 && res.j && res.j.data && cloud.tries < 3) {
          cloud.tries++;
          core.db = mergeDocs(core.db, res.j.data);
          dropIndex();
          migrate();
          cloud.rev = +res.j.rev || 0;
          persist(); writeRev(slug, cloud.rev); healSeq(); notify();
          cloud.again = true;
        }
        // 413 : le catalogue dépasse une borne du serveur. Rien n'a été écrit en
        // ligne ; la copie locale reste entière, le drapeau « à remonter » aussi.
        // Le serveur ne tronque plus en silence : on le dit au commerçant.
        if (res.status === 413) { tooLarge(res.j || {}); return; }
        // 401 / 503 / 500 → on garde tout en local et on retentera plus tard.
      })
      .catch(() => { /* hors ligne : la vente continue, la remontée attendra */ })
      .then(() => {
        cloud.busy = false;
        if (cloud.again) { cloud.again = false; schedulePush(400); }
      });
  }

  /* A checkout reservation is a small server-side compare-and-swap against the
     current catalogue. Unlike the background full-document mirror, it returns a
     definite answer before payment: either these exact variants are held, or the
     till must not collect money. Network failure remains an explicit offline
     fallback; a real stock refusal never does. */
  function saleStockAction(action, ref, lines) {
    load();
    if (!cloudOn() || typeof fetch !== 'function') return Promise.resolve({ ok: false, offline: true });
    return import('./request-deadline.mjs').then(({ deadlineFetch }) => deadlineFetch('/api/catalog', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: core.VENUE, stockAction: action, ref: String(ref || '').slice(0, 64), lines: lines || [] }),
    }, 4500)).then((r) => r.json().then((j) => ({ status: r.status, j })).catch(() => ({ status: r.status, j: null })))
      .then((res) => {
        if (res.status === 200 && res.j && res.j.ok && res.j.data) {
          core.db = mergeDocs(core.db, res.j.data); core.partial = false;
          dropIndex(); migrate(); materialize(core.db);
          cloud.rev = Math.max(cloud.rev, +res.j.rev || 0);
          persist(); writeRev(core.VENUE, cloud.rev); healSeq(); notify();
          if (ledger.ahead.mine) { markCatalogDirty(); schedulePush(0); }
          return { ok: true };
        }
        if (res.status === 409 && res.j && res.j.error === 'stock-insufficient') {
          if (res.j.data) {
            core.db = mergeDocs(core.db, res.j.data); core.partial = false; dropIndex(); migrate(); materialize(core.db);
            cloud.rev = Math.max(cloud.rev, +res.j.rev || 0); persist(); writeRev(core.VENUE, cloud.rev); notify();
            if (ledger.ahead.mine) { markCatalogDirty(); schedulePush(0); }
          }
          return { ok: false, issue: res.j.issue || null };
        }
        /* The till can legitimately have a durable local catalogue before the
           shared catalogue table is available (freshly paired shop, migration
           still rolling out, or the first background upload not accepted yet).
           Those replies are explicit non-writes: no server hold exists, so the
           established offline checkout path is safe and will publish the sale
           with its idempotency reference later. Treating every 409/503 as an
           ambiguous hold blocked a stocked shop at “Vérification du stock…”. */
        const reason = (res.j && res.j.error) || '';
        if ((res.status === 409 && reason === 'catalog-missing')
            || (res.status === 503 && (reason === 'unmigrated' || reason === 'not-configured'))) {
          return { ok: false, offline: true, reason };
        }
        if (res.status === 409) {
          if (res.j && res.j.data) {
            core.db = mergeDocs(core.db, res.j.data); core.partial = false; dropIndex(); migrate(); materialize(core.db);
            cloud.rev = Math.max(cloud.rev, +res.j.rev || 0); persist(); writeRev(core.VENUE, cloud.rev); notify();
            if (ledger.ahead.mine) { markCatalogDirty(); schedulePush(0); }
          }
          return { ok: false, fatal: true, reason: (res.j && res.j.error) || 'stock-contention' };
        }
        if (res.status === 401 || res.status === 403 || res.status === 400) {
          return { ok: false, fatal: true, reason: (res.j && res.j.error) || 'stock-action-refused' };
        }
        /* Once a request was sent, a lost/5xx response is ambiguous: Cloudflare
           may have committed the hold before the connection broke. Never fall
           back to a second local debit. Retrying the same ref is idempotent. */
        return { ok: false, fatal: true, uncertain: true, reason: reason || ('http-' + res.status) };
      }).catch(() => ({ ok: false, fatal: true, uncertain: true, reason: 'network-uncertain' }));
  }

  function reserveSale(ref, lines) { return saleStockAction('reserve', ref, lines); }
  function confirmSale(ref, shown) {   // shown : { ref, actor } affichés au registre (échange : clé ≠ ticket)
    /* Confirm locally first. If the network disappears after the card terminal
       approves, the next catalogue push carries `vente`, never an ambiguous hold. */
    let touched = false;
    (core.db.moves || []).forEach((m) => {
      if (m && m.ref === ref && m.why === 'reserve') {
        m.why = 'vente'; touched = true;
        /* La réservation n'entre pas au registre (TRANSIENT dans
           maison-stock-movements.js) et la renommer ne bouge aucun stock : la
           vente confirmée n'y entrait donc jamais. C'est ici qu'elle devient une
           sortie de marchandise, c'est ici qu'on la raconte. */
        const v = varById(m.vid);
        if (v) {
          const d = +m.d || 0, after = Math.round(+(v.ledgerStock ?? v.stock) || 0);
          journal({ id: m.id, variant: v, at: +m.at || now(), delta: d, before: after - d, after,
            why: 'vente', actor: m.actor || (shown && shown.actor) || '', ref: (shown && shown.ref) || m.ref || '' });
        }
      }
    });
    if (touched) commit();
    return saleStockAction('confirm', ref);
  }
  function releaseSale(ref) {
    /* Release locally before asking the server. If Wi-Fi dies between opening and
       cancelling payment, the inverse movement remains durable and retries through
       the ordinary catalogue mirror. IDs match the server action, so both routes
       arriving is still exactly one release. */
    const held = (core.db.moves || []).filter((m) => m && m.ref === ref && m.why === 'reserve');
    const paid = (core.db.moves || []).some((m) => m && m.ref === ref && m.why === 'vente');
    if (!paid && held.length) {
      let at = now();
      held.forEach((m) => {
        const id = 'rel-' + String(m.id).slice(0, 60);
        if ((core.db.moves || []).some((x) => x && x.id === id)) return;
        const v = varById(m.vid); at = Math.max(at + 1, baseAtOf(v) + 1, (+m.at || 0) + 1);
        core.db.moves.push({ id, vid: m.vid, d: -(+m.d || 0), at, why: 'release', ref: String(ref).slice(0, 64) });
      });
      materialize(core.db); commit();
    }
    return saleStockAction('release', ref);
  }

  /* ─── « et dans l'autre boutique ? » ──────────────────────────────────────
   *
   * Un commerçant à deux magasins scanne un article à Casa pour une cliente qui
   * veut du 40 : il ne reste que du 38 ici. La réponse — « il y en a trois à
   * Marrakech » — existait déjà dans D1, sous le même compte, mais rien ne la
   * demandait. Le vendeur téléphonait, ou renonçait.
   *
   * Le serveur (functions/api/stock/lookup.js) répond pour TOUS les magasins du
   * compte d'un coup, et c'est lui qui décide lesquels : la liste des
   * établissements vit dans le localStorage de ce navigateur, la lui faire
   * confiance laisserait n'importe qui nommer le magasin qu'il veut lire.
   *
   * Trois précautions, parce que ceci se déclenche sur un SCAN — le geste qui
   * doit rester instantané :
   *   · jamais bloquant. Le scan affiche le stock local immédiatement ; ce qui
   *     revient d'ici ne fait que compléter le panneau, plus tard.
   *   · `cloudOn()`, comme le reste de la synchro : une session de démonstration
   *     n'appelle rien, et un magasin de démo ne peut pas en interroger un vrai.
   *   · un compte MONO-magasin arrête de demander. La première réponse dit
   *     combien de magasins existent ; s'il n'y a que celui-ci, `solo` se pose et
   *     les scans suivants n'atteignent plus le réseau du tout. */
  const cross = { solo: false, cache: Object.create(null), inflight: Object.create(null) };

  function crossStock(opts) {
    opts = opts || {};
    const code = String(opts.code || '').trim();
    const q = String(opts.q || '').trim();
    if (!code && q.length < 2) return Promise.resolve(null);
    if (!cloudOn()) return Promise.resolve(null);
    // Un seul établissement sur ce compte : la question n'a pas de sens.
    if (cross.solo && !opts.force) return Promise.resolve(null);

    const slug = core.VENUE;
    /* La référence entre dans la clé du cache : le propriétaire vient peut-être
       de la poser depuis le tableau de bord sur un article scanné il y a dix
       secondes, et servir la réponse d'avant lui montrerait « rien ailleurs »
       juste après avoir fait le geste censé y remédier. */
    const key = slug + '|' + (code ? 'c:' + code : 'q:' + q.toLowerCase())
      + '|s:' + String(opts.sku || '').trim().toLowerCase();
    // Deux scans du même code à quelques secondes d'intervalle (l'employé
    // rescanne pour montrer l'écran à la cliente) ne font qu'un appel.
    const hit = cross.cache[key];
    if (hit && Date.now() - hit.at < 30000) return Promise.resolve(hit.res);
    if (cross.inflight[key]) return cross.inflight[key];

    /* La référence commune part AVEC le code. Le code seul ne suffit pas : une
     * étiquette imprimée ici ne veut rien dire dans l'autre magasin, et c'est
     * précisément le cas du commerçant qui étiquette lui-même sa marchandise.
     * Le serveur essaie le code d'abord (le plus sûr quand c'est un vrai
     * code fabricant) et retombe sur la référence. */
    const sku = String(opts.sku || '').trim();
    const url = '/api/stock/lookup?from=' + encodeURIComponent(slug)
      + (code ? '&code=' + encodeURIComponent(code) : '&q=' + encodeURIComponent(q))
      + (sku ? '&sku=' + encodeURIComponent(sku) : '');

    const p = fetch(url, { headers: { Accept: 'application/json' } })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((res) => {
        // Le magasin actif a changé pendant l'aller-retour : cette réponse parle
        // d'ailleurs, on la jette plutôt que de l'afficher sous le mauvais nom.
        if (slug !== core.VENUE) return null;
        if (!res || !res.ok || !Array.isArray(res.stores)) return null;
        if (res.stores.length <= 1) { cross.solo = true; return null; }
        const out = {
          code: res.code || '',
          // Seulement les AUTRES : le magasin où l'on se tient est déjà à l'écran.
          stores: res.stores.filter((s) => s && !s.self),
        };
        cross.cache[key] = { at: Date.now(), res: out };
        return out;
      })
      .catch(() => null)      // hors ligne → le scan local a déjà répondu
      .then((v) => { delete cross.inflight[key]; return v; });

    cross.inflight[key] = p;
    return p;
  }

  // Changer de magasin invalide tout : « l'autre boutique » ne désigne plus les
  // mêmes, et un compte solo ici peut être multi-magasins là.
  function crossReset() {
    cross.solo = false;
    cross.cache = Object.create(null);
    cross.inflight = Object.create(null);
  }

  // Le magasin actif vient de changer (ou la page vient de s'ouvrir) : on lit sa
  // copie serveur une fois.
  function cloudBind() {
    const slug = core.VENUE;
    if (!cloudOn() || cloud.read[slug] || cloud.asking === slug) return;   // deux réveils à l'ouverture ne téléchargent pas deux fois le catalogue (2,8 Mo chez Vogue)
    cloud.dirty = !!dirtyToken(slug); cloud.asking = slug;
    pull(true).finally(() => { if (cloud.asking === slug) cloud.asking = ''; });
  }

  /* Revenir sur l'onglet est le moment où l'on veut voir ce que l'AUTRE appareil
   * a fait — la caisse a vendu pendant qu'on regardait ailleurs. On relit, sans
   * marteler le serveur. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!cloudOn() || Date.now() - cloud.last < 20000) return;
    pull(false);
  });

  /* An offline stock movement must not wait for a second sale to reach D1.
     Browser `online` is only a wake-up hint; pushNow still handles failures and
     revision conflicts safely. */
  window.addEventListener('online', () => {
    if (!cloudOn()) return;
    if (cloud.dirty) schedulePush(0);
    else if (Date.now() - cloud.last >= 20000) pull(false);
  });

  /* A till can stay visible for an entire shift. Visibility-only refresh meant
     two open tills never learned about each other's sales. Poll only hosted real
     pages, only while visible, and retain the existing 20 s floor. */
  if (window.location && typeof window.setInterval === 'function') {
    window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !cloudOn() || cloud.busy) return;
      if (Date.now() - cloud.last >= 20000) pull(false);
    }, 20000);
  }

  // Une modification en attente ne doit pas mourir avec l'onglet.
  window.addEventListener('pagehide', () => {
    if (cloud.timer) { clearTimeout(cloud.timer); cloud.timer = null; pushNow({ keepalive: true }); }
  });

  return {
    cloud, DIRTY_KEY, markCatalogDirty, schedulePush, pull, cloudBind,
    reserveSale, confirmSale, releaseSale, crossStock, crossReset,
  };
};

window.__kiwiBoutiqueCatalogParts.csv = function (core) {
  'use strict';
  const { catById, variantsOf, COLOR_BY_ID, famOf } = core;

  /* ───────────────── CSV export (simple) ─────────────────
     `couleur` is the general family, the same word the merchant sees on screen,
     so a report reads like the shop does. `couleur_saisie` carries the original
     shade when there was one — a re-import or an accountant looking at last
     season's records still finds "Bleu nuit" next to its Bleu. */
  /* Le `cout` fait partie de l'export, sinon la boucle « exporter → corriger
     dans Excel → réimporter » perdrait silencieusement le prix d'achat de tout
     le stock — et avec lui la valorisation et la marge. L'import lit cette
     colonne (BOUTIQUE_COLS.cout dans assets/catalog-import.js) : les deux bouts
     doivent bouger ensemble. */
  function exportCsv(dress) {   // dress : les colonnes d'un métier (market-shelf.js)
    const rows = [['produit', 'categorie', 'couleur', 'couleur_saisie', 'taille', 'prix_mad', 'cout', 'stock', 'code_barres', 'type']];
    core.db.products.filter((p) => !p.archived).forEach((p) => {
      const cat = catById(p.categoryId);
      variantsOf(p.id).forEach((v) => {
        const fam = COLOR_BY_ID(famOf(v));
        (v.barcodes.length ? v.barcodes : [{ code: '', type: '' }]).forEach((b) => {
          rows.push([p.name, cat ? cat.name : '', fam ? fam.label : v.colorLabel, v.colorSource || '', v.size, p.priceMAD, p.cost || '', v.stock, b.code, b.type]); Object.assign(rows[rows.length - 1], { by: p.soldBy, cat: cat, sup: p.supplierId });
        });
      });
    });
    const cell = (c) => {
      let s = String(c == null ? '' : c);
      if (/^[\t\r ]*[=+\-@]/.test(s) && !/^-\d+([.,]\d+)?$/.test(s)) s = "'" + s;
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    if (typeof dress === 'function') dress(rows); if (core.db.products.some((p) => p.soldBy)) rows.forEach((r, i) => r.push(i ? r.by || 'piece' : 'vendu_par')); return rows.map((r) => r.map(cell).join(',')).join('\n');
  }

  return { exportCsv };
};

/* Second puits local, uniquement quand localStorage refuse. Les opérations
 * sont sérialisées ; les documents en attente sont remplacés par le dernier
 * de CHAQUE clé, jamais par celui d'une autre boutique. */
window.__kiwiBoutiqueCatalogParts.well = function () {
  'use strict';
  let opening, tail = Promise.resolve();
  const pending = new Map(), copies = new Set();
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      try {
        const r = window.indexedDB.open('kiwi-catalog', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('docs');
        r.onsuccess = () => resolve(r.result);
        r.onerror = r.onblocked = () => reject(new Error('catalog storage unavailable'));
      } catch (e) { reject(e); }
    });
    return opening;
  }
  function transaction(key, action, value) {
    return open().then(db => new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('docs', action === 'get' ? 'readonly' : 'readwrite');
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = tx.onabort = () => reject(new Error('catalog storage transaction failed'));
        const store = tx.objectStore('docs');
        const r = action === 'put' ? store.put(value, key) : store[action](key);
        r.onsuccess = () => { result = r.result; };
      } catch (e) { reject(e); }
    }));
  }
  function enqueue(fn) { const job = tail.then(fn); tail = job.catch(() => {}); return job; }
  function save(key, doc, done, owner) {
    if (doc == null && !copies.has(key)) return;
    if (doc != null) copies.add(key);
    const job = { doc: doc == null ? null : JSON.parse(JSON.stringify(doc)), done, owner: String(owner || '') };
    if (pending.has(key)) { pending.set(key, job); return; }
    pending.set(key, job);
    enqueue(() => {
      const next = pending.get(key); pending.delete(key);
      return transaction(key, next.doc == null ? 'delete' : 'put', { doc: next.doc, at: Date.now(), owner: next.owner })
        .then(() => { if (next.doc == null && !pending.has(key)) copies.delete(key); next.done(true); }, () => next.done(false));
    });
  }
  return { read: key => enqueue(() => transaction(key, 'get').then(copy => { if (copy) copies.add(key); return copy; })), save };
};

window.__kiwiBoutiqueCatalogParts.wholeQuantity = function (value) {
  if (Number.isInteger(Number(value))) return true;
  const fr = 'Le stock se compte en unités entières, en kilos entiers pour un article au poids.';
  const layer = window.KiwiI18n;
  // The till translates the French itself; the dashboard reads its key, French last.
  const text = window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(fr)
    : layer && (layer.T[layer.getLang()]?.['catalog.wholeUnits'] || layer.T.fr['catalog.wholeUnits']);
  const translate = () => text || fr; // no language layer yet: French, the base language, never silence
  if (window.Kiwi?.toast) window.Kiwi.toast(translate(), { type: 'error' });
  else if (window.toast) window.toast(translate());
  else if (window.alert) window.alert(translate());
  return false;
};
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · BOUTIQUE CATALOG · le rayon et la réserve
 * ---------------------------------------------------------------------------
 * Une partie de window.KiwiBoutiqueCatalog (assets/boutique-catalog.js),
 * chargée après assets/boutique-catalog-parts.js (qui crée le registre) et
 * avant lui. La caisse charge les deux en un seul fichier,
 * assets/boutique-catalog-till.js (cat parts + shelf). Facultative : sans elle, le catalogue s'écrit en entier
 * dans le stockage rapide, comme avant.
 *
 * Pourquoi. Un catalogue repris d'une autre caisse traîne des milliers de
 * références épuisées. La Maison en Vogue (20 nov. 2026) : 2 948 articles dont
 * 2 442 à zéro, 2,5 Mo de JSON, dans un stockage rapide (localStorage) de
 * ~5 M caractères qu'il partage avec les ventes et le carnet clients. Plein,
 * l'écriture échouait, la caisse restait sur une vieille copie de 91 articles.
 *
 * Le découpage. Au-delà de SPLIT_AT, le stockage rapide ne garde que le RAYON :
 * les articles en stock, les services et les articles sans déclinaison, avec
 * leurs déclinaisons, les catégories, les suppressions et le journal (~430 Ko
 * chez Vogue). Il porte la marque `_shelf`. Le catalogue COMPLET part dans la
 * réserve : IndexedDB (base « kiwi-catalog », la même que le secours), sans
 * plafond pratique. À l'ouverture la caisse dessine le rayon tout de suite ;
 * la réserve rejoint la mémoire quelques millisecondes plus tard.
 *
 * Les trois règles qui rendent ça sûr (assets/boutique-catalog-parts.js) :
 *   1. `partial` : tant que la mémoire n'a que le rayon, rien ne remonte au
 *      serveur. Le serveur reçoit toujours le document ENTIER ; le rayon seul
 *      effacerait en ligne tout ce qui est épuisé. pushNow() relit d'abord.
 *   2. pull() ne conclut jamais « déjà à jour » sur le rayon seul : sans
 *      réserve lisible (navigateur nettoyé), la copie serveur complète revient.
 *   3. Le serveur lui-même refuse un envoi qui omet des articles sans les avoir
 *      supprimés (functions/api/catalog.js, « items-omitted ») : un onglet
 *      d'avant ce découpage qui lirait un rayon ne peut rien effacer.
 *
 * La réserve n'est réécrite que depuis une mémoire complète. Chaque réécriture
 * réussie touche FULL_KEY pour que les autres onglets la relisent.
 * tools/catalog-shelf-split-test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════ */
window.__kiwiBoutiqueCatalogParts.shelf = function () {
  'use strict';
  const SPLIT_AT = 1000000;
  const FULL_KEY = (key) => 'kiwiCatalogFull:' + key;

  /* Le rayon : ce qui peut se vendre. Un article sans déclinaison ou un
     service reste (son stock ne se lit pas sur ses déclinaisons). */
  function shelfOf(doc) {
    const vs = doc.variants || [], live = new Set(), hasVar = new Set();
    vs.forEach((v) => { if (!v) return; hasVar.add(v.productId); if ((+v.stock || 0) > 0) live.add(v.productId); });
    const keep = (p) => p && (p.format === 'service' || !hasVar.has(p.id) || live.has(p.id));
    const products = (doc.products || []).filter(keep);
    const ids = new Set(products.map((p) => p.id));
    return Object.assign({}, doc, {
      products, variants: vs.filter((v) => v && ids.has(v.productId)),
      _shelf: { cold: (doc.products || []).length - products.length },
    });
  }

  /* Ce qui s'écrit dans le stockage rapide. Une mémoire partielle s'écrit
     toujours en rayon : elle ne doit jamais passer pour un catalogue entier. */
  /* Mesurer le document entier coûte une sérialisation de 2,8 Mo à CHAQUE
     écriture (La Maison en Vogue, 4 déc. 2026 : ~110 ms par vente sur la
     machine de test ralentie comme un vieil iPad). Une fois mesuré très au-dessus
     du seuil, un catalogue qui garde au moins les trois quarts de ses articles
     reste découpé sans être remesuré. Découper un document qui tiendrait est
     sans danger (c'est le chemin sûr) ; l'inverse ne peut pas arriver ici. */
  let measured = { len: 0, n: 0 };
  function text(doc, partial) {
    const n = (doc.products || []).length;
    if (!partial && !(measured.len > 2 * SPLIT_AT && n >= measured.n * 0.75)) {
      const full = JSON.stringify(doc); measured = { len: full.length, n };
      if (full.length <= SPLIT_AT) return { text: full, split: false };
    }
    return { text: JSON.stringify(shelfOf(doc)), split: true };
  }

  /* Le catalogue complet dans la réserve. `done(kept)` dit si elle a pris ;
     un succès prévient les autres onglets. Rend `ok` (l'écriture rapide). */
  function keep(well, key, doc, owner, done, ok) {
    well.save(key, doc, (kept) => {
      done(kept);
      if (kept) { try { localStorage.setItem(FULL_KEY(key), Date.now().toString(36)); } catch (e) {} }
    }, owner);
    return ok;
  }

  return { SPLIT_AT, FULL_KEY, shelfOf, text, keep };
};

/* ── Un catalogue illisible n'est plus recouvert (r22, catalogue#B0) ─────────
 * load() lisait un document coupé (stockage plein en pleine écriture, autre
 * version) comme « pas de catalogue », démarrait un document vide et l'écrivait
 * à la place : les modifications d'articles pas encore remontées disparaissaient
 * sans trace. Les octets bruts sont mis de côté avant toute écriture, sous
 * <clé>:corrupt:<empreinte>, annoncés (kiwi:catalog-corrupt) et rendus au
 * panneau des copies à vérifier (assets/queue-recovery.js) par recoveryCopies().
 * Sans place pour la copie, elle reste en mémoire et l'original illisible n'est
 * pas réécrit (held) : les écritures suivantes partent au secours IndexedDB,
 * qui survit au rechargement. tools/catalog-corrupt-recovery-test.mjs. */
window.__kiwiBoutiqueCatalogParts.corrupt = function () {
  'use strict';
  const PREFIX = 'kiwiBoutiqueCatalog:v1:', MARK = ':corrupt:';
  const memory = {}, held = {};
  function hash(raw) { let h = 2166136261; for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + raw.length.toString(36); }
  function keep(key, raw) {
    if (!raw) return;
    const copy = key + MARK + hash(raw);
    let kept = 'local';
    try { if (localStorage.getItem(copy) !== raw) localStorage.setItem(copy, raw); } catch (e) { kept = 'memory'; memory[copy] = raw; held[key] = copy; }
    try { window.dispatchEvent(new CustomEvent('kiwi:catalog-corrupt', { detail: { doc: key, key: copy, kept } })); } catch (e) {}
  }
  function stored() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0 && k.indexOf(MARK) > 0) out.push(k); } } catch (e) {} return out; }
  /* () → la liste ; (copie) → ses octets ; (copie, true) → l'accusé efface la copie. */
  function copies(copy, acknowledge) {
    if (copy === undefined) {
      const list = stored().map((k) => { let raw = ''; try { raw = localStorage.getItem(k) || ''; } catch (e) {} return { key: k, doc: k.slice(0, k.indexOf(MARK)), kept: 'local', bytes: 2 * raw.length }; });
      Object.keys(memory).forEach((k) => list.push({ key: k, doc: k.slice(0, k.indexOf(MARK)), kept: 'memory', bytes: 2 * memory[k].length }));
      return list;
    }
    if (acknowledge !== true) { if (memory[copy] !== undefined) return memory[copy]; try { return localStorage.getItem(copy); } catch (e) { return null; } }
    delete memory[copy];
    Object.keys(held).forEach((doc) => { if (held[doc] === copy) delete held[doc]; });
    try { localStorage.removeItem(copy); } catch (e) {}
    return true;
  }
  return { keep, held: (key) => !!held[key], copies };
};

/* ⚠⚠ PHOTO_RULE · jusqu'à 5 photos par produit, la 1re va à la caisse (fondateur,
   14 déc. 2026). La règle vit dans functions/api/_rules-photos.js, copiée ici
   par tools/build-shared-rules.mjs ; assets/boutique-catalog.js la lit sous
   PARTS.photos. Rangée dans ce fichier pour voyager dans le paquet de la caisse
   (boutique-catalog-till.js) sans nouvelle balise <script>. */
window.__kiwiBoutiqueCatalogParts.photos = (function () {
  /* GENERATED SHARED KiwiProductPhotos BEGIN */
  /* Copy of functions/api/_rules-photos.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiProductPhotos = (function () {
    /* ═════════════════════════════════════════════════════════════════════════════
     * ⚠⚠ PHOTO_RULE · UP TO 5 PHOTOS PER PRODUCT, THE FIRST ONE GOES TO THE TILL
     *    (founder's decision, 14 Dec 2026, for Kiwi Commerce. Do not weaken it.)
     * ---------------------------------------------------------------------------
     * Kiwi Commerce promises the merchant: create the product in your Kiwi
     * inventory and it appears on your website by itself. Nobody sells online
     * with one picture; a product page needs 4 or 5. So a product carries:
     *
     *   · `photo`        the FIRST photo, the cover. It is the ONLY one the till,
     *                    the inventory, the dashboard, Order Pro and every other
     *                    surface read. A merchant with no online shop has this one
     *                    photo and nothing else changes for them.
     *   · `extraPhotos`  photos 2 to 5 (4 at most), in the order the shopper sees
     *                    them. Read by the ONLINE SHOP ONLY: /api/shop/catalog
     *                    sends `photos` = [photo, ...extraPhotos]. Absent when
     *                    empty, so a 3,000-item catalogue carries no extra bytes.
     *
     * Invariants:
     *   1. never more than 5 photos in all, never the same URL twice;
     *   2. never photos 2 to 5 without a cover: when `photo` empties (the till
     *      removes the picture), the next one moves up and becomes the till photo;
     *   3. they travel WITH `photo`, under the same `mediaAt` clock, through both
     *      merges (functions/api/_rules-catalog.js and its copy in
     *      assets/boutique-catalog-parts.js) and the server clean-up
     *      (functions/api/catalog.js › sanitize). Miss one of those and the photos
     *      vanish on the first round trip with nobody noticing;
     *   4. NEVER turn `photo` into an array: twenty screens read `p.photo`.
     *
     * Who writes: the dashboard product sheet offers 5 slots only when the store
     * has Kiwi Commerce on (features.commerce), one photo otherwise
     * (assets/pages-pro-boutique.js › _bqxShopOn). Guarded by
     * tools/product-photos-test.mjs, wired into tools/check.js. Spec:
     * docs/specs/product-photos.md.
     *
     * This module is pure. tools/build-shared-rules.mjs copies it into
     * assets/boutique-catalog-shelf.js (so into the till bundle
     * boutique-catalog-till.js), where assets/boutique-catalog.js uses it.
     * ═════════════════════════════════════════════════════════════════════════════ */

    const MAX_PHOTOS = 5;

    /* The cover and the extras as one clean list: trimmed, no blanks, no
       duplicates, 5 at most, cover first. */
    function photoList(cover, extra) {
      return [cover].concat(Array.isArray(extra) ? extra.slice(0, 20) : [])
        .map((u) => String(u == null ? '' : u).trim())
        .filter((u, i, all) => u && all.indexOf(u) === i)
        .slice(0, MAX_PHOTOS);
    }

    /* Every photo of a product, the cover first. What the online shop shows. */
    function photosOf(p) {
      return p ? photoList(p.photo, p.extraPhotos) : [];
    }

    /* Writes the rule onto a product record: `photo` = the first, `extraPhotos` =
       the rest, or no `extraPhotos` key at all when there is none. */
    function setPhotos(p, cover, extra) {
      const list = photoList(cover, extra);
      p.photo = list[0] || '';
      if (list.length > 1) p.extraPhotos = list.slice(1);
      else delete p.extraPhotos;
      return p;
    }
    return { MAX_PHOTOS, photoList, photosOf, setPhotos };
  })();
  /* GENERATED SHARED KiwiProductPhotos END */
  return KiwiProductPhotos;
})();

/* L'ordre des tailles, même chemin : la règle vit dans functions/api/_rules-size-order.js. */
window.__kiwiBoutiqueCatalogParts.sizes = (function () {
  /* GENERATED SHARED KiwiSizeOrder BEGIN */
  /* Copy of functions/api/_rules-size-order.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiSizeOrder = (function () {
    /* L'ordre où l'on lit des tailles : taille unique, XS, S, M, 3XL ; puis les nombres (37 avant 37,5 avant 38,
       6 mois avant 2 ans) ; puis le reste, dans l'ordre où il a été créé. Une taille ajoutée après coup se range à sa
       place partout : fenêtre des tailles, étiquettes, fiche de vente, page du client (25 déc. 2026). */
    function sizeRank(size) {
      const s = String(size).trim().toUpperCase();
      if (s === 'TU') return 0;
      const letter = /^(?:(\d)X|(X*))([SL])\b|^M\b/.exec(s);
      if (letter) {
        const x = letter[1] ? Number(letter[1]) : (letter[2] || '').length;
        return letter[3] === 'S' ? 10 - x : letter[3] === 'L' ? 12 + x : 11;
      }
      const number = /^\d+(?:[.,]\d+)?/.exec(s);
      return number ? 100 + Number(number[0].replace(',', '.')) * (/ANS?\b|YEARS?\b/.test(s) ? 12 : 1) : 1e6;
    }
    function sortSizes(list) {
      return list.slice().sort((a, b) => sizeRank(a) - sizeRank(b)
        || (sizeRank(a) < 1e6 ? String(a).localeCompare(String(b), 'fr', { numeric: true }) : 0));
    }
    return { sizeRank, sortSizes };
  })();
  /* GENERATED SHARED KiwiSizeOrder END */
  return KiwiSizeOrder;
})();
