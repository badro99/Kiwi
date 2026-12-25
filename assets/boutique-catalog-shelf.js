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
