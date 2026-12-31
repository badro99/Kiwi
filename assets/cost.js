/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · assets/cost.js — window.KiwiCost
 * ---------------------------------------------------------------------------
 * LE COÛT DE REVIENT. Un seul résolveur, pour toute l'application.
 *
 * Avant lui, quatre écrans répondaient à « combien me coûte ce produit » et
 * aucun ne se parlait : le tableau de bord divisait par une constante de métier
 * (69 % en restauration, pour toujours et pour tout le monde), le catalogue
 * boutique lisait son propre champ, la démo portait trois barèmes contradictoires.
 * Ici, une seule question, une seule réponse, une seule façon de dire « je ne
 * sais pas ».
 *
 * ── LA RÈGLE QUI TIENT TOUT LE RESTE ───────────────────────────────────────
 * `of()` rend `null` quand le coût n'est pas connu. JAMAIS zéro, JAMAIS une
 * moyenne de métier, JAMAIS le prix de vente. Un coût inventé ne se voit pas :
 * il se propage dans la marge, dans le bénéfice, dans le rapport du jour, et le
 * commerçant fonde un changement de prix dessus. `null` remonte jusqu'à l'écran
 * et s'y affiche « non chiffré » — ce qui est désagréable, visible, et vrai.
 *
 * ── OÙ VIT LE COÛT, ET POURQUOI PAS SUR L'ARTICLE ──────────────────────────
 * Le premier réflexe est de poser `cost` sur l'article de la carte, à côté du
 * prix. C'est impossible, pour deux raisons vérifiées dans le code :
 *
 *   1. GET /api/menu SANS `?mine=1` est PUBLIC (functions/api/menu.js) — c'est
 *      ce que sert une puce NFC ou un QR de table à n'importe quel passant.
 *      Un `cost` sur l'article publierait les prix d'achat du commerçant, donc
 *      ses marges et ses fournisseurs, sur l'internet ouvert.
 *   2. Même en l'acceptant, il serait effacé. `sanitizeMenu` est une liste
 *      blanche fermée, et `pull()` réécrit la réponse du serveur PAR-DESSUS le
 *      document local (menu-catalog.js). Tout champ hors liste disparaît à la
 *      première synchro entre deux appareils — silencieusement.
 *
 * Le coût vit donc dans SON document, `costs`, privé, par établissement, à côté
 * de la carte et jamais dedans. Le seul chemin serveur est /api/store, qui
 * n'est lisible qu'authentifié.
 *
 * ── LA CHAÎNE DE RÉSOLUTION ────────────────────────────────────────────────
 *   1. une fiche technique complète   → coût du lot / rendement   src:'recipe'
 *   2. un produit boutique avec cost  → ce coût                   src:'variant'
 *   3. un coût forfaitaire saisi      → ce coût                   src:'flat'
 *   4. sinon                          → null                      src:null
 *
 * L'ordre compte : quand un patron construit une fiche technique pour un plat
 * qu'il avait chiffré à la louche, la fiche gagne, sans qu'il ait à effacer
 * l'ancien chiffre. Et AUCUN écran en aval ne change quand il passe de l'un à
 * l'autre — c'est tout l'intérêt d'avoir un résolveur plutôt que deux features.
 * (Les fiches techniques arrivent en phase 6 ; l'étage 1 est déjà là pour que
 * rien n'ait à bouger le jour où elles atterrissent.)
 *
 * ── HT OU TTC : LA QUESTION QUI FAUSSE TOUTES LES MARGES ────────────────────
 * Une vente de 100 MAD sur un coût de 60 MAD n'est PAS 40 % de marge si les
 * 100 MAD contiennent 20 % de TVA : la TVA n'appartient pas au commerçant.
 * La marge réelle est (83,33 − 60) / 83,33 = 28 %. Se tromper là surévalue
 * TOUTES les marges du produit d'environ le taux de TVA, et le commerçant
 * l'apprend de son comptable, pas de nous.
 *
 * On ne devine pas : la fiche reçu de l'établissement porte déjà la réponse
 * (KiwiReceipt.config().vat = { mode:'none'|'rate', rate, included }), et son
 * défaut est `mode:'none'` parce que beaucoup de petits commerces marocains ne
 * facturent pas la TVA. Tant que le patron ne l'a pas activée, on calcule sur
 * le prix tel qu'il est saisi et on le dit. Dès qu'elle est activée en TTC, on
 * ramène le chiffre d'affaires au HT avant de retrancher le coût.
 *
 * Charge me APRÈS venue-store.js et boutique-catalog.js, AVANT dateRange.js et
 * finance.js.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  if (!window.KiwiStore || !window.KiwiStore.define) {
    console.warn('cost.js loaded before venue-store.js');
    return;
  }

  /* ─────────────────────────── le document ─────────────────────────── */
  /* `items` est une CARTE id → { cost, at, by } et non un tableau : le coût se
   * lit article par article, des centaines de fois par rendu du tableau de bord,
   * et un tableau imposerait un balayage à chaque ligne de chaque vente.
   *
   * `at` (quand le chiffre a été saisi) n'est pas décoratif : un prix d'achat
   * de farine saisi il y a onze mois n'est plus un prix d'achat, c'est un
   * souvenir. C'est ce qui permettra de dire « ce coût date » au lieu de le
   * présenter comme frais. */
  const blank = () => ({ items: {}, ingredients: [], recipes: {}, charges: [], targets: {}, seq: 0, removed: { items: {}, recipes: {} } });

  /* ── SUPPRESSIONS ET ÉGALITÉS ───────────────────────────────────────────
   * `removed.items[id]` / `removed.recipes[id]` : l'instant où le patron a
   * effacé ce coût ou cette fiche, sur la même horloge (`at`) que la saisie.
   * Sans cette pierre tombale, l'union de la fusion rendait le coût effacé dès
   * qu'un appareil resté en retard le renvoyait : la marge du plat repartait
   * sur un chiffre que le patron avait retiré exprès. Ordre : le plus récent
   * gagne ; à égalité exacte, l'effacement gagne sur la saisie (un coût retiré
   * ne revient jamais par hasard d'horloge), et entre deux saisies de même
   * instant on départage sur leur contenu, pour que l'ordre de fusion ne
   * change jamais le résultat. */
  const stable = (v) => {
    if (!v || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  };
  const stampOf = (x) => (x && Number.isFinite(+x.at) ? +x.at : 0);
  const newer = (x, y) => {
    if (!y) return x;
    if (!x) return y;
    const ax = stampOf(x), ay = stampOf(y);
    if (ax !== ay) return ax > ay ? x : y;
    return stable(x) >= stable(y) ? x : y;
  };
  const REMOVED_KEEP_MS = 400 * 864e5;
  function mergeRemoved(a, b) {
    const out = {};
    [a, b].forEach((m) => {
      Object.keys(m || {}).forEach((id) => {
        const t = +m[id];
        if (Number.isFinite(t) && t > 0 && !(out[id] >= t)) out[id] = t;
      });
    });
    return out;
  }
  function mergeMap(mine, theirs, gone) {
    const out = {};
    const a = mine || {}, b = theirs || {};
    new Set([...Object.keys(b), ...Object.keys(a)]).forEach((id) => {
      const w = newer(a[id], b[id]);
      if (w == null) return;
      if (gone[id] != null && gone[id] >= stampOf(w)) return;   // effacé après (ou en même temps que) la saisie
      out[id] = w;
    });
    return out;
  }

  const store = window.KiwiStore.define('costs', {
    /* Private cross-device mirror.  The public menu never receives costs; the
     * authenticated /api/store contract now explicitly accepts this document. */
    cloud: 'costs',
    blank,
    isEmpty: (d) => !d || (!Object.keys(d.items || {}).length
                        && !Object.keys((d.removed && d.removed.items) || {}).length
                        && !Object.keys((d.removed && d.removed.recipes) || {}).length
                        && !(d.charges || []).length
                        && !Object.keys(d.recipes || {}).length),
    /* Deux appareils qui chiffrent la même carte en même temps : on garde les
     * DEUX jeux de coûts, et pour un article touché des deux côtés, le plus
     * récemment saisi. Écraser par « le mien gagne » ferait perdre une soirée
     * de saisie au patron qui a chiffré sur l'iPad pendant que sa femme
     * chiffrait sur le portable. */
    merge: (mine, theirs) => {
      const out = Object.assign({}, theirs || {}, mine || {});
      const rm = {
        items: mergeRemoved(mine && mine.removed && mine.removed.items, theirs && theirs.removed && theirs.removed.items),
        recipes: mergeRemoved(mine && mine.removed && mine.removed.recipes, theirs && theirs.removed && theirs.removed.recipes),
      };
      const horizon = Date.now() - REMOVED_KEEP_MS;
      [rm.items, rm.recipes].forEach((m) => Object.keys(m).forEach((id) => { if (m[id] < horizon) delete m[id]; }));
      out.removed = rm;
      out.items = mergeMap(mine && mine.items, theirs && theirs.items, rm.items);
      out.recipes = mergeMap(mine && mine.recipes, theirs && theirs.recipes, rm.recipes);
      /* `ingredients` — le prix d'achat de chaque matière — était le seul bloc
       * que ce fusionneur ne protégeait pas : l'Object.assign du début le
       * remplaçait en bloc par celui de CE navigateur. Or la caisse ne charge
       * pas restaurant-recipes.js, donc son document porte toujours
       * `ingredients: []` ; le premier envoi du terminal effaçait sur le serveur
       * les prix saisis au tableau de bord, et toutes les fiches techniques
       * retombaient à un coût matière nul — sans rien signaler, puisqu'une
       * fiche sans prix rend `null`, jamais une erreur. Même règle que pour les
       * articles et les fiches : on garde les deux jeux, et pour un ingrédient
       * touché des deux côtés, la saisie la plus récente. */
      const ga = Array.isArray(mine && mine.ingredients) ? mine.ingredients : [];
      const gb = Array.isArray(theirs && theirs.ingredients) ? theirs.ingredients : [];
      const ing = new Map();
      gb.forEach((x) => { if (x && x.id) ing.set(String(x.id), x); });
      ga.forEach((x) => {
        if (!x || !x.id) return;
        const y = ing.get(String(x.id));
        if (!y || newer(x, y) === x) ing.set(String(x.id), x);
      });
      out.ingredients = Array.from(ing.values());
      /* Les règles d'emballage (PACK plus bas) : un seul bloc, le plus
       * récemment réglé gagne (`at`). La caisse ne les règle jamais ; sa copie
       * ancienne ne doit pas écraser celle du tableau de bord. */
      const pm = mine && mine.packaging, pt = theirs && theirs.packaging;
      if (pm || pt) out.packaging = (+(pm && pm.at) || 0) >= (+(pt && pt.at) || 0) ? (pm || pt) : pt;
      return out;
    },
  });

  const subs = new Set();
  function notify() { subs.forEach((fn) => { try { fn(); } catch (_) {} }); }
  store.subscribe(() => notify());

  // A blank or missing price is unknown, never 0 (+null and +'' both read 0).
  const num = (v) => { if (v == null || (typeof v === 'string' && !v.trim())) return null; const n = +v; return Number.isFinite(n) && n >= 0 ? n : null; };
  // Equivalent recipe arithmetic must round a floating half-cent consistently.
  const r2 = (n) => Math.round(n * 100 + Number.EPSILON * Math.abs(n * 100)) / 100;
  const r4 = (n) => Math.round(n * 10000) / 10000;
  const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();

  /* ─────────────────────────── la base TVA ─────────────────────────── */
  /* `mode` dit à l'écran quelle phrase écrire sous les chiffres. On ne rend
   * jamais un taux que le commerçant n'a pas activé lui-même. */
  function basis() {
    let v = null;
    try {
      const cfg = window.KiwiReceipt && window.KiwiReceipt.config && window.KiwiReceipt.config();
      v = cfg && cfg.vat;
    } catch (_) { v = null; }
    if (!v || v.mode !== 'rate') return { mode: 'none', rate: 0, included: false };
    const rate = +v.rate || 0;
    if (!(rate > 0)) return { mode: 'none', rate: 0, included: false };
    return { mode: 'rate', rate, included: v.included !== false };
  }
  /* Le chiffre d'affaires sur lequel une marge se calcule. TTC ⇒ on retire la
   * TVA ; HT ou pas de TVA ⇒ le montant est déjà le bon. */
  function netOf(amount, b) {
    const bb = b || basis();
    const a = +amount || 0;
    if (bb.mode !== 'rate' || !bb.included) return a;
    return a / (1 + bb.rate / 100);
  }

  /* ─────────────────────── le catalogue boutique ─────────────────────── */
  /* Relu à chaque appel de coverage(), pas à chaque ligne : le catalogue d'une
   * boutique tient quelques centaines de produits et une vente en touche trois. */
  function shopIndex() {
    const byId = new Map(); const byName = new Map();
    try {
      const cat = window.KiwiBoutiqueCatalog;
      if (!cat) return { byId, byName };
      const key = window.KiwiBoutiqueVenueKey && window.KiwiBoutiqueVenueKey();
      if (key) cat.use(key);
      (cat.listProducts({ includeArchived: true }) || []).forEach((p) => {
        if (!p) return;
        if (p.id) byId.set(String(p.id), p);
        const n = norm(p.name);
        /* Premier arrivé gagne : deux produits homonymes ne peuvent pas être
         * départagés par un nom, et prendre le dernier serait aussi arbitraire
         * que prendre le premier — mais au moins c'est stable d'un rendu à l'autre. */
        if (n && !byName.has(n)) byName.set(n, p);
      });
    } catch (_) {}
    return { byId, byName };
  }

  /* ──────────────────────── le carnet de la carte ──────────────────────── */
  /* `KiwiMenuStore.items()`, pas `.get()` : le module n'expose pas son document
   * brut (voir la fin de menu-catalog.js). Le try/catch qui entoure ça a déjà
   * masqué l'erreur une fois — le repli par nom rendait silencieusement « non
   * chiffré » sur tout l'historique d'un patron qui venait de chiffrer sa
   * carte. Un catch qui avale une faute de frappe d'API ne protège personne. */
  function menuIndex() {
    const byId = new Map(); const byName = new Map();
    try {
      const M = window.KiwiMenuStore;
      const list = (M && typeof M.items === 'function' && M.items()) || [];
      list.forEach((it) => {
        if (!it) return;
        if (it.id) byId.set(String(it.id), it);
        const n = norm(it.name);
        if (n && !byName.has(n)) byName.set(n, it);
      });
    } catch (_) {}
    return { byId, byName };
  }

  /* ─────────────────────── le carnet des fiches ─────────────────────── */
  function recipeNameIndex(d) {
    const by = new Map();
    Object.keys((d && d.recipes) || {}).forEach((id) => {
      if (/^(prep|opt):/.test(id) || (d.recipes[id] && d.recipes[id].kind === 'prep')) return;  // une préparation ne se vend pas
      const n = norm(d.recipes[id] && d.recipes[id].name);
      if (n && !by.has(n)) by.set(n, String(id));
    });
    return by;
  }

  /* IDENTITÉ RETROUVÉE POUR UNE LIGNE QUI N'EN A PAS.
   * Une part d'addition partagée, une vente d'avant la phase 5, une ligne
   * saisie au libellé libre : le ticket ne porte que le nom du plat. Le grand
   * livre repêche déjà exactement ce cas (inventory-consumption.js ·
   * recipeByName) et sort la marchandise ; sans le même repêchage ici, le
   * stock bougeait mais la marge restait vide — chez un restaurant dont toute
   * la carte est chiffrée en fiches techniques, 94 % du chiffre d'affaires
   * ressortait « non chiffré ».
   * Ce repli ne se déclenche QUE quand l'identifiant est absent : quand une
   * identité stable existe, elle reste souveraine (deux produits peuvent
   * porter le même nom, et un renommage ne doit pas réécrire la marge passée). */
  function aliasOf(name, d, ctx) {
    const n = norm(name);
    if (!n) return '';
    const menu = (ctx && ctx.menu) || menuIndex();
    const hit = menu.byName.get(n);
    if (hit && hit.id) return String(hit.id);
    const rx = ctx
      ? (ctx.recipeByName || (ctx.recipeByName = recipeNameIndex(d)))
      : recipeNameIndex(d);
    return rx.get(n) || '';
  }

  /* ═════════════════════════════ of() ═════════════════════════════
   * ref = { kind:'menu'|'shop'|'', id, name }
   * Rend { mad, src, at } — `mad` null quand rien n'est connu. */
  function of(ref, ctx) {
    const r = ref || {};
    const d = ctx && ctx.doc ? ctx.doc : store.get();
    const id = r.id ? String(r.id) : '';
    const key = id || aliasOf(r.name, d, ctx);

    // 1 · fiche technique (phase 6 — le crochet existe, le moteur viendra)
    const rec = key && d.recipes ? d.recipes[key] : null;
    // Le coût total écrit dans la recette est le coût du plat, ingrédients complets ou non.
    const total = rec ? num(rec.total) : null;
    if (total > 0) return { mad: r2(total), src: 'recipe', at: +rec.at || 0 };
    if (rec && rec.status === 'complete') {
      const c = recipeCost(rec, d, key);
      if (c != null) return { mad: r2(c), src: 'recipe', at: +rec.at || 0 };
      /* Une fiche déclarée complète qui ne se chiffre plus (un prix d'achat
       * effacé depuis, une sous-recette perdue) ne retombe PAS sur le coût
       * forfaitaire tapé pour le plat : la fiche a pris la main, et le chiffre
       * à la louche qu'elle remplaçait afficherait une marge qui a l'air
       * mesurée. On dit « non chiffré », et la fiche indique quoi compléter. */
      return { mad: null, src: null, at: 0 };
    }

    // 2 · le prix d'achat d'un produit boutique, déjà saisi et déjà synchronisé
    if (r.kind !== 'menu') {
      const shop = (ctx && ctx.shop) || shopIndex();
      const p = (id && shop.byId.get(id)) || (r.name ? shop.byName.get(norm(r.name)) : null);
      const c = p ? num(p.cost) : null;
      if (c != null && c > 0) return { mad: r2(c), src: 'variant', at: 0 };
    }

    // 3 · le coût forfaitaire, tapé par le patron dans sa carte
    let flat = key && d.items ? d.items[key] : null;
    if (!flat && r.name) {
      /* Repli par NOM. Une vente d'avant la phase 5 ne porte pas l'identifiant
       * de l'article — seulement son libellé. Sans ce repli, un commerçant qui
       * a chiffré toute sa carte verrait quand même « non chiffré » sur tout son
       * historique, et conclurait que la saisie n'a servi à rien. */
      const menu = (ctx && ctx.menu) || menuIndex();
      const hit = menu.byName.get(norm(r.name));
      if (hit && hit.id && d.items) flat = d.items[hit.id];
    }
    const fc = flat ? num(flat.cost) : null;
    if (fc != null && fc > 0) return { mad: r2(fc), src: 'flat', at: +flat.at || 0 };

    // 4 · on ne sait pas, et on le dit.
    return { mad: null, src: null, at: 0 };
  }

  /* Coût d'une fiche technique. Rend null dès qu'UN ingrédient manque : une
   * fiche à moitié chiffrée qui rendrait un coût partiel serait pire qu'aucune
   * — elle donnerait une marge trop belle, avec l'air d'être mesurée. */
  /* GENERATED SHARED KiwiOptionIds BEGIN */
  /* Copy of functions/api/_rules-option-ids.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiOptionIds = (function () {
    /* Quelles options d'une ligne de vente sont reliées au stock : celles qui ont
     * une fiche `opt:<id du choix>` dans le document des coûts
     * (assets/menu-option-stock.js). Une règle, deux lecteurs : le décompte du
     * stock (assets/inventory-consumption.js) et le coût matière (assets/cost.js).
     * Les deux doivent voir les MÊMES options, sinon le stock sort une canette que
     * la marge ne compte pas.
     *
     * Le choix se trouve par son identifiant (caisse : opts[].c ou optionIds ;
     * vente rapide : options[].id ; app serveur : optionChoices[].choiceId). Une
     * commande venue d'ailleurs ne porte plus que le texte « Groupe : Choix » que
     * le serveur a validé : on le relit, et un nom ambigu ne rend rien. */
    const fold = (v) => String(v == null ? '' : v).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '');
    const listOf = (v) => (Array.isArray(v) ? v : []);

    function optionChoiceIds(line, recipes) {
      const book = recipes || {};
      const out = [];
      const seen = new Set();
      let structured = false;
      const add = (raw) => {
        const id = String(raw == null ? '' : raw);
        if (!id) return;
        structured = true;
        if (!seen.has(id) && book['opt:' + id]) { seen.add(id); out.push(id); }
      };
      if (!line) return out;
      listOf(line.opts).forEach((o) => { if (o) add(o.c || o.choiceId); });
      listOf(line.optionIds).forEach(add);
      listOf(line.options).forEach((o) => { if (o) add(typeof o === 'object' ? o.id : o); });
      listOf(line.optionChoices).forEach((o) => { if (o && (o.choiceId || o.id)) add(o.choiceId || o.id); });
      if (structured) return out;
      const wanted = [];
      listOf(line.optionChoices).forEach((o) => { if (o && o.label) wanted.push({ group: String(o.group || ''), name: fold(o.label) }); });
      const text = typeof line.optionText === 'string' ? line.optionText : (typeof line.options === 'string' ? line.options : '');
      if (!wanted.length && text) {
        text.split(/\s*·\s*/).forEach((part) => {
          const at = part.indexOf(':');
          if (at > 0) wanted.push({ groupName: fold(part.slice(0, at)), name: fold(part.slice(at + 1)) });
        });
      }
      if (!wanted.length) return out;
      const keys = Object.keys(book).filter((k) => k.indexOf('opt:') === 0 && book[k]);
      wanted.forEach((w) => {
        const hits = keys.filter((k) => {
          const r = book[k];
          if (fold(r.name) !== w.name) return false;
          return w.group ? String(r.group || '') === w.group : fold(r.groupName) === w.groupName;
        });
        const id = hits.length === 1 ? hits[0].slice(4) : '';
        if (id && !seen.has(id)) { seen.add(id); out.push(id); }
      });
      return out;
    }
    return { optionChoiceIds };
  })();
  /* GENERATED SHARED KiwiOptionIds END */
  /* Une option reliée au stock (« Supplément cheddar », « Boisson : Coca-Cola »)
   * coûte ce qu'elle sort : sa fiche `opt:<choix>`, chiffrée comme une recette,
   * par plat. 0 sans option reliée ; null dès qu'une option reliée ne se chiffre
   * pas, pour la même raison qu'une fiche à moitié chiffrée : jamais un coût
   * partiel qui embellirait la marge. */
  function optionUnitCost(line, d) {
    let sum = 0;
    for (const id of KiwiOptionIds.optionChoiceIds(line, d.recipes)) {
      const rec = d.recipes['opt:' + id];
      const c = rec && rec.item ? of({ kind: 'menu', id: rec.item }, { doc: d }).mad   // un article de la carte coûte ce qu'il coûte vendu seul
        : rec && rec.status === 'complete' ? recipeCost(rec, d, 'opt:' + id) : null;
      if (c == null) return null;
      sum += c;
    }
    return sum;
  }
  /* Le coût d'une ligne de vente, options comprises. Un coût relu au grand
   * livre (src 'frozen') les contient déjà : ses sorties de la ligne incluent
   * celles des options, on ne les ajoute pas deux fois. */
  function withOptions(hit, line, d) {
    if (!hit || hit.mad == null || !(hit.mad > 0) || hit.src === 'frozen') return hit;
    const extra = optionUnitCost(line, d);
    return extra == null ? null : (extra > 0 ? Object.assign({}, hit, { mad: hit.mad + extra }) : hit);
  }

  function recipeCost(rec, d, key) {
    const ing = new Map();
    (d.ingredients || []).forEach((x) => { if (x && x.id) ing.set(String(x.id), x); });
    return recipeCostIn(rec, d, ing, new Set(key ? [String(key)] : []), new Map());
  }
  /* Aucune limite de profondeur : une sauce dans une base dans une garniture
   * dans un plat se chiffre jusqu'au bout. Seul un cycle (une recette qui se
   * contient elle-même, directement ou par détour) s'arrête, sur `path`, la
   * chaîne en cours de descente. `memo` garde le coût de chaque sous-recette
   * déjà calculée, pour qu'un losange de sous-recettes partagées ne se
   * recalcule pas en exponentielle. */
  function recipeCostIn(rec, d, ing, path, memo) {
    if (!rec || !Array.isArray(rec.lines) || !rec.lines.length) return null;
    let sum = 0;
    for (const ln of rec.lines) {
      if (!ln) return null;
      if (ln.sub) {
        const sid = String(ln.sub);
        const sr = d.recipes && d.recipes[sid];
        if (!sr || sr.status !== 'complete') return null;
        if (path.has(sid)) return null;              // cycle : jamais de valeur
        let c;
        if (memo.has(sid)) c = memo.get(sid);
        else {
          path.add(sid);
          c = recipeCostIn(sr, d, ing, path, memo);
          path.delete(sid);
          memo.set(sid, c);
        }
        if (c == null) return null;
        sum += c * (+ln.qty || 0);
        continue;
      }
      const g = ing.get(String(ln.ing));
      const unit = g ? num(g.useCost) : null;
      if (unit == null) return null;
      sum += unit * (+ln.qty || 0);
    }
    const y = +rec.yield || 1;
    return y > 0 ? sum / y : null;
  }

  /* ═══════════════════════════ ledger() ═══════════════════════════
   * LE registre des ventes d'une période, ligne par ligne, avec son coût.
   * Un seul moteur pour toutes les pages qui parlent de marge : la vue
   * d'ensemble (coverage) et la Performance des plats lisent les mêmes
   * lignes, avec les mêmes règles, donc ne peuvent plus se contredire.
   *
   * Les règles, une fois pour toutes :
   *   · une vente annulée (void) n'entre pas dans les livres ;
   *   · un même règlement reçu deux fois (même id, ou même ticket, même
   *     milliseconde, même montant, même panier : KiwiDayReport.settlementKey)
   *     compte une fois, et le doublon écarté est déclaré ;
   *   · un remboursement est un montant négatif, ou une ligne du registre
   *     KiwiRefunds : il réduit le net de la période. Il n'est
   *     PAS réparti par plat, et la page Finance le dit ;
   *   · une remise au ticket (lignes 50, encaissé 45) est répartie au prorata
   *     sur les lignes de CE ticket, comme le fait la base de TVA, et son
   *     montant est déclaré ; un ticket encaissé au-dessus de ses lignes
   *     (frais, pourboire) n'augmente jamais une ligne ;
   *   · le coût d'une ligne : coût gelé sur la ligne à la vente, sinon le coût
   *     que le grand livre de stock a enregistré en sortant la marchandise de
   *     CE ticket (consumedUnitCost), sinon la fiche technique (opts.lineCost,
   *     puis of()), sinon le coût forfaitaire, sinon null. Jamais zéro. Un coût
   *     qui n'était ni gelé ni lu au grand livre est le coût d'aujourd'hui
   *     appliqué au passé : compté à part (`todayCostQty`) ;
   *   · une ligne à 0 MAD (un choix dans une formule) garde sa quantité, sans
   *     chiffre d'affaires ni coût : la formule porte les deux ;
   *   · une ligne OFFERTE (`offered`/`of` posé par la caisse, ou tout ticket
   *     `complimentary`) n'a pas de chiffre d'affaires mais sa marchandise est
   *     partie : elle garde son coût (row.offered, row.cost), compté à part
   *     (summarize › offeredCost, KiwiChargesEngine.steps › goods.offered),
   *     jamais dans la part chiffrée ni dans le coût des ventes. */
  const saleAmount = (s) => {
    const cents = s && (s.amountCents != null ? s.amountCents : s.amount_cents);
    if (cents != null && Number.isFinite(Number(cents))) return Number(cents) / 100;
    const a = Number(s && (s.amount != null ? s.amount : s.total));
    return Number.isFinite(a) ? a : 0;
  };
  const lineQtyOf = (l) => Math.max(0, +(l && (l.qty != null ? l.qty : l.q)) || 0);
  const lineIdOf = (l) => String((l && (l.itemId != null ? l.itemId : l.id != null ? l.id : l.i)) || '');
  const lineNameOf = (l) => String((l && (l.name || l.n || l.baseName || l.bn)) || '');
  /* LE COÛT QUE LE GRAND LIVRE A DÉJÀ ENREGISTRÉ POUR UN TICKET.
   * Quand la ligne de vente n'a pas gelé son coût, le grand livre de stock
   * (inventory-consumption.js) en a pourtant gardé la trace : chaque sortie
   * « sale » porte le prix de revient réellement alloué ce jour-là, par lot, et
   * le rang de la ligne dans le ticket (meta.line). Relire les prix de la fiche
   * d'aujourd'hui pour une vente d'il y a trois mois réécrirait la marge passée
   * à chaque hausse du beurre. On additionne donc les sorties de la ligne.
   * Prudence : un seul coût inconnu, une sortie annulée en cuisine ou un
   * ticket dont la quantité ne concorde plus rendent la ligne inutilisable
   * (jamais un coût partiel, qui donnerait une marge trop belle) ; l'appelant
   * retombe alors sur la fiche d'aujourd'hui, comptée dans `todayCostQty`. */
  function consumptionIndex() {
    const out = new Map();
    try {
      const I = window.KiwiInventory;
      if (!I || typeof I.history !== 'function') return out;
      if (typeof I.isReal === 'function' && !I.isReal()) return out;
      const rows = I.history(null) || [];
      const reversed = new Set();
      rows.forEach((r) => { if (r && r.reversalOf) reversed.add(String(r.reversalOf)); });
      rows.forEach((r) => {
        if (!r || r.reason !== 'sale' || r.refType !== 'sale' || !r.refId) return;
        const m = r.meta || {};
        if (m.line == null) return;
        const key = String(r.refId) + '|' + m.line;
        const g = out.get(key) || { cost: 0, ok: true, item: '', lineQty: null };
        const qty = Math.abs(+r.qty), unit = r.unitCost == null || r.unitCost === '' ? NaN : +r.unitCost;
        if (!(+r.qty < 0) || !Number.isFinite(unit) || unit < 0 || reversed.has(String(r.id))) g.ok = false;
        else g.cost += qty * unit;
        if (m.sourceItemId) g.item = String(m.sourceItemId);
        if (m.lineQty != null && Number.isFinite(+m.lineQty)) g.lineQty = +m.lineQty;
        out.set(key, g);
      });
    } catch (_) { return new Map(); }
    return out;
  }
  function consumedUnitCost(index, refs, lineNo, qty, itemId) {
    for (const ref of refs) {
      const g = index.get(ref + '|' + lineNo);
      if (!g) continue;
      if (!g.ok || !(g.cost > 0) || !(qty > 0)) return null;
      if (g.lineQty != null && Math.abs(g.lineQty - qty) > 1e-9) return null;
      if (itemId && g.item && g.item !== itemId) return null;
      return g.cost / qty;
    }
    return null;
  }
  function ledger(sales, opts) {
    const o = opts || {};
    const from = o.from, to = o.to;
    const inWindow = (ts) => !((from != null && ts < from) || (to != null && ts >= to));
    const doc = store.get();
    const ctx = { doc, shop: shopIndex(), menu: menuIndex() };
    const b = o.basis || basis();
    let keyOf = typeof o.settlementKey === 'function' ? o.settlementKey : null;
    if (!keyOf) { try { keyOf = window.KiwiDayReport && window.KiwiDayReport.settlementKey; } catch (_) { keyOf = null; } }
    const out = {
      basis: b, from: from == null ? null : from, to: to == null ? null : to,
      grossN: 0, gross: 0, voidN: 0, dupN: 0, dupAmt: 0, refundN: 0, refunds: 0, net: 0,
      unitemisedN: 0, unitemisedAmt: 0, feeAmt: 0, listed: 0, collected: 0, discounts: 0, lines: [],
      /* Les ventes gardées, une par ticket : comment elles ont été payées et
       * par quel canal elles sont arrivées. Les commissions (assets/charges.js)
       * se calculent sur ces ventes-là et aucune autre, pour qu'un ticket
       * annulé ou reçu deux fois ne paie pas sa commission non plus. */
      sales: [],
    };
    const seenId = new Set(), seenKey = new Set(), seenRefund = new Set();
    let consumed = null;                     // lu une fois, seulement si une ligne n'a pas de coût gelé
    const refund = (e) => {
      const id = String(e.saleId || e.id || e.cursor || '');
      if (id) { if (seenRefund.has(id)) return; seenRefund.add(id); }
      out.refundN++; out.refunds += Math.abs(saleAmount(e));
    };
    (sales || []).forEach((e) => {
      if (!e) return;
      const ts = +e.ts || 0;
      if (!inWindow(ts)) return;
      if (e.void_ts || e.voided) { out.voidN++; return; }
      /* Sans montant du tout, les lignes SONT le montant ; un 0 explicite (un
       * ticket offert) compte ses quantités, sans chiffre d'affaires. */
      const hasAmt = e.amountCents != null || e.amount_cents != null || e.amount != null || e.total != null;
      const lines = Array.isArray(e.lines) ? e.lines : [];
      const rows = lines.map((l, lineNo) => {
        const qty = lineQtyOf(l);
        const t = Number(l && (l.total != null ? l.total : l.t));
        const u = Number(l && (l.unitPrice != null ? l.unitPrice : l.unit != null ? l.unit : l.u != null ? l.u : l.price));
        let listed = Number.isFinite(t) && t >= 0 ? t : (Number.isFinite(u) && u >= 0 ? u * qty : null);
        if (listed == null) { const f = o.fallbackPrice ? num(o.fallbackPrice(l)) : null; listed = (f || 0) * qty; }
        return { l, lineNo, qty, listed };
      }).filter((r) => r.qty > 0);
      const sum = rows.reduce((n, r) => n + r.listed, 0);
      const amt = hasAmt ? saleAmount(e) : sum;
      if (e.kind === 'refund' || amt < 0) { refund(e); return; }
      if (!(amt > 0) && !rows.length) return;
      const id = String(e.saleId || e.id || (e.cursor ? 'c' + e.cursor : ''));
      if (id) { if (seenId.has(id)) return; seenId.add(id); }
      let k = '';
      try { k = keyOf ? keyOf({ id, ref: e.receiptRef || e.ref, ts, amount: amt, lines: e.lines }) : ''; } catch (_) { k = ''; }
      if (k && seenKey.has(k)) { out.dupN++; out.dupAmt += amt; return; }
      if (k) seenKey.add(k);
      out.grossN++; out.gross += amt;
      /* l0/ln : ses lignes dans out.lines ; fee : ses frais de livraison. La
       * marge pas à pas (KiwiChargesEngine.steps) y lit, vente par vente, la
       * marchandise, l'emballage et le canal. */
      const gift = String(e.method || '').toLowerCase() === 'complimentary';
      const sale = { id, ts, amount: amt, method: String(e.method || ''), channel: String(e.channel || ''),
        parts: Array.isArray(e.paymentParts) && e.paymentParts.length ? e.paymentParts : null, l0: out.lines.length, ln: 0, fee: 0 };
      out.sales.push(sale);
      if (!rows.length) { out.unitemisedN++; out.unitemisedAmt += amt; return; }
      const ratio = sum > 0 ? Math.min(1, amt / sum) : 1;
      if (sum > amt) out.discounts += sum - amt;
      else out.unitemisedAmt += amt - sum;       // frais, service : encaissé, pas dans une ligne
      rows.forEach(({ l, lineNo, qty, listed }) => {
        const collected = listed * ratio;
        /* Une ligne `fee` (frais de livraison d'une zone) est encaissée mais
         * n'est pas une marchandise : elle n'a pas de coût d'achat à saisir.
         * Elle rejoint les frais et services hors ligne au lieu d'apparaître
         * « à chiffrer » dans les marges. */
        if (String((l && (l.kind != null ? l.kind : l.kd)) || '') === 'fee') { out.unitemisedAmt += collected; out.feeAmt += collected; sale.fee += collected; return; }
        const itemId = lineIdOf(l), name = lineNameOf(l);
        out.listed += listed; out.collected += collected;
        const row = { ts, saleId: id, line: l, itemId, name, kind: (l && l.kind) || '', qty, listed, collected,
          net: netOf(collected, b), unit: null, src: null, frozen: false, cost: null };
        const ofUnit = +(l && (l.offered != null ? l.offered : l.of)) || 0;
        if (!(collected > 0) && row.kind !== 'formula-part' && (ofUnit > 0 || (gift && listed > 0))) {
          row.offered = true;
          row.offeredValue = ofUnit > 0 ? ofUnit * qty : listed;   // ce que la ligne valait au prix de la carte
        }
        if (collected > 0 || row.offered) {
          const frozen = num(l && (l.unitCost != null ? l.unitCost : l.k));
          let hit = null;
          if (frozen != null && frozen > 0) hit = { mad: frozen, src: 'frozen' };
          if (!hit) {
            if (!consumed) consumed = consumptionIndex();
            if (consumed.size) {
              const refs = [e.ref, e.receiptRef, e.id, e.saleId].filter(Boolean).map((x) => String(x).slice(0, 100));
              const spent = consumedUnitCost(consumed, refs, lineNo, qty, itemId);
              if (spent != null && spent > 0) hit = { mad: spent, src: 'frozen' };   // coût d'origine relu au grand livre
            }
          }
          if (!hit && o.lineCost) { try { hit = o.lineCost(l, itemId); } catch (_) { hit = null; } }
          if (!hit || hit.mad == null) hit = of({ kind: row.kind, id: itemId, variantId: (l && l.variantId) || '', name }, ctx);
          hit = withOptions(hit, l, doc);
          if (hit && hit.mad != null && hit.mad > 0) {
            row.unit = hit.mad; row.src = hit.src || null; row.frozen = hit.src === 'frozen';
            row.cost = hit.mad * qty;
          }
        }
        out.lines.push(row); sale.ln++;
      });
    });
    (o.refunds || []).forEach((e) => {
      if (!e) return;
      if (!inWindow(+e.ts || 0) || e.void_ts || e.voided) return;
      refund(e);
    });
    out.net = out.gross - out.refunds;
    return out;
  }
  /* Le résumé d'un registre : ce que la vue d'ensemble affiche. */
  function summarize(L) {
    const b = L.basis;
    let revenueCosted = 0, cost = 0, todayCostQty = 0, costedQty = 0, offeredCost = 0, offeredQty = 0, offeredUncostedQty = 0, offeredValue = 0;
    const missing = new Map();
    L.lines.forEach((r) => {
      if (r.offered && !(r.collected > 0)) {
        offeredQty += r.qty; offeredValue += +r.offeredValue || 0;
        if (r.cost != null) offeredCost += r.cost; else offeredUncostedQty += r.qty;
        return;
      }
      if (!(r.collected > 0)) return;
      if (r.cost == null) {
        const key = norm(r.name) || '?';
        const m = missing.get(key) || { name: r.name || '', revenue: 0, units: 0, id: r.itemId };
        m.revenue += r.collected; m.units += r.qty;
        missing.set(key, m);
        return;
      }
      revenueCosted += r.collected; cost += r.cost; costedQty += r.qty;
      if (!r.frozen) todayCostQty += r.qty;
    });
    const revenue = L.gross;
    const netCosted = netOf(revenueCosted, b);
    return {
      revenue: r2(revenue),
      revenueDetailed: r2(L.collected),
      revenueCosted: r2(revenueCosted),
      /* La marge se dit toujours sur une base HORS TAXE quand la TVA est
       * activée en TTC — sinon elle est surévaluée d'environ le taux. */
      netCosted: r2(netCosted),
      cost: r2(cost),
      profit: r2(netCosted - cost),
      marginPct: netCosted > 0 ? r2(((netCosted - cost) / netCosted) * 100) : null,
      pctDetailed: revenue > 0 ? r2((L.collected / revenue) * 100) : null,
      pctCosted: revenue > 0 ? r2((revenueCosted / revenue) * 100) : null,
      basis: b,
      refunds: r2(L.refunds), refundN: L.refundN, net: r2(L.net),
      discounts: r2(L.discounts), dupN: L.dupN, dupAmt: r2(L.dupAmt), voidN: L.voidN,
      /* Frais de livraison encaissés (aucune marchandise : hors de la base des
       * 50 % chiffrés) et l'offert : coût connu, quantités, valeur carte. */
      fees: r2(L.feeAmt || 0),
      offeredCost: r2(offeredCost), offeredQty, offeredUncostedQty, offeredValue: r2(offeredValue),
      /* Coût d'aujourd'hui appliqué à une vente passée (rien de gelé sur la
       * ligne) : un changement de prix d'achat réécrirait ce passé-là. */
      todayCostQty, costedQty,
      /* Trié par ce que ça coûte de ne pas le savoir : le patron chiffre ses
       * gros vendeurs d'abord et la couverture bouge tout de suite. Une liste
       * alphabétique le ferait commencer par « Amlou » et abandonner. */
      missing: Array.from(missing.values()).sort((a, c) => c.revenue - a.revenue),
    };
  }

  /* ═══════════════════════════ coverage() ═══════════════════════════
   * « Sur quelle part de mon chiffre d'affaires cette marge est-elle calculée ? »
   *
   * C'est LA donnée qui rend le reste croyable. Un chiffre partiel que le
   * commerçant sait partiel se lit et se corrige ; un chiffre complet en
   * apparence qui s'avère partiel détruit la confiance dans tout l'écran.
   *
   * Trois montants, jamais un seul :
   *   revenue        — tout ce qui est entré en caisse sur la période
   *   revenueDetailed— la part dont on connaît le détail article
   *   revenueCosted  — la part dont on connaît AUSSI le coût
   * La marge ne se calcule que sur la troisième. Calculé par ledger() :
   * annulations, doublons et remboursements y suivent les mêmes règles que la
   * Performance des plats. */
  function coverage(sales, from, to, opts) {
    return summarize(ledger(sales, Object.assign({}, opts || {}, { from, to })));
  }

  /* ───────────────────────────── écriture ───────────────────────────── */
  /* mad null ou 0 ⇒ on EFFACE l'entrée. « 0 » ne veut pas dire « gratuit », il
   * veut dire « je ne sais pas encore » — et un 0 conservé rendrait 100 % de
   * marge, exactement le chiffre inventé qu'on cherche à supprimer. */
  function setItemCost(itemId, mad, who) {
    const id = String(itemId || ''); if (!id) return null;
    return store.update((d) => {
      d.items = d.items || {};
      const c = num(mad);
      if (c == null || c <= 0) {
        /* Pierre tombale : sans elle un appareil en retard rend le coût effacé. */
        const prev = d.items[id];
        delete d.items[id];
        d.removed = d.removed || { items: {}, recipes: {} };
        d.removed.items = d.removed.items || {};
        d.removed.items[id] = Math.max(Date.now(), stampOf(prev) + 1, +d.removed.items[id] + 1 || 0);
      }
      /* Un coût unitaire est un taux : le centime détruit les ingrédients
       * suivis au gramme (0,0045 MAD/g). Les montants restent arrondis en aval. */
      else {
        const gone = d.removed && d.removed.items && +d.removed.items[id];
        d.items[id] = { cost: r4(c), at: Math.max(Date.now(), gone ? gone + 1 : 0), by: String(who || '') };
        if (gone) delete d.removed.items[id];
      }
      return d;
    });
  }
  /* Efface la fiche miroir d'une recette, avec sa pierre tombale. */
  function removeRecipe(recipeId, vid) {
    const id = String(recipeId || ''); if (!id) return null;
    return store.update((d) => {
      const prev = d.recipes && d.recipes[id];
      d.recipes = d.recipes || {};
      delete d.recipes[id];
      d.removed = d.removed || { items: {}, recipes: {} };
      d.removed.recipes = d.removed.recipes || {};
      d.removed.recipes[id] = Math.max(Date.now(), stampOf(prev) + 1, +d.removed.recipes[id] + 1 || 0);
      return d;
    }, vid);
  }
  function itemCost(itemId) {
    const e = store.get().items[String(itemId || '')];
    return e ? num(e.cost) : null;
  }

  /* La marge d'un article, à l'unité. Sert la ligne vivante sous le champ de
   * saisie et la colonne du tableau. Rend null — jamais 0, jamais 100 — dès
   * qu'il manque le prix ou le coût. */
  function marginOf(price, cost) {
    const p = num(price); const c = num(cost);
    if (p == null || c == null || !(p > 0) || !(c > 0)) return null;
    const net = netOf(p, basis());
    if (!(net > 0)) return null;
    return { net: r2(net), profit: r2(net - c), pct: r2(((net - c) / net) * 100) };
  }

  /* Les articles de la carte qui n'ont pas de coût, du plus vendu au moins
   * vendu. C'est la file de travail du patron : finie, ordonnée par impact. */
  function listMissing(sales, from, to) {
    return coverage(sales, from, to).missing;
  }

  /* ── LES EMBALLAGES, SORTIS DU STOCK ──────────────────────────────────
   * Un sac kraft, une barquette, un gobelet s'achètent chez un fournisseur et
   * se comptent comme la marchandise. `costs.packaging` (ce document, lu par
   * la caisse) dit ce qui part avec une commande qui QUITTE le commerce :
   *   · channels[canal] : par commande (« * » : tout canal qui sort) ;
   *   · cats[catégorie] : par plat, par défaut pour la catégorie ;
   *   · items[plat]     : par plat, prime sur sa catégorie ([] : aucun) ;
   *   · smart           : une entrée par commande avec `per` (un sac pour
   *                       4 articles) se multiplie : 9 articles, 3 sacs ;
   *   · all             : boutique, chaque vente emporte son sac, au comptoir
   *                       comme en livraison (voir chanOf).
   * Le tableau de bord compile catégories et exceptions en `byItem` et fige
   * le coût de chaque article dans `art` (assets/packaging-setup.js) : la
   * caisse n'a ni la carte ni le stock détaillé, et le stock et la marge
   * lisent ainsi la même liste. Une entrée : { a: article, q: quantité dans
   * l'unité de l'article, per?: articles par emballage }. Off (`on` faux ou
   * absent), rien ne change : l'emballage en MAD du document `charges` reste
   * la règle (charges-engine.js › packagingOf). */
  const PACK = (function () {
    /* Le commerce lui-même : sur place, en salle, au serveur, à l'hôtel. Seuls
     * l'à emporter et les plateformes (glovo, yassir, kooul, livraison, pf…)
     * font sortir la commande. */
    const STAYS = { '': 1, surplace: 1, counter: 1, walkin: 1, dashboard: 1, generic: 1, hotel: 1, room: 1, salle: 1, comptoir: 1, caisse: 1, pos: 1,
      table: 1, qr: 1, dining: 1, terrace: 1, terrasse: 1, kiwi: 1, serveur: 1, orderpro: 1, historique: 1 };
    const SKIP = { service: 1, tip: 1, tax: 1, payment: 1, class: 1, pt: 1, 'formula-part': 1 };
    const chKey = (c) => String(c == null ? '' : c).trim().toLowerCase().slice(0, 24);
    const leaves = (c) => !STAYS[chKey(c)];
    const q3 = (x) => Math.round(x * 1000) / 1000;
    function kit(raw) {
      if (!Array.isArray(raw)) return null;
      const out = [];
      raw.slice(0, 12).forEach((e) => {
        const a = e && String(e.a || '').slice(0, 80), q = Number(e && e.q), per = Math.round(Number(e && e.per));
        if (!a || !(q > 0 && q <= 1000)) return;
        const k = { a, q: q3(q) };
        if (per >= 1 && per <= 99) k.per = per;
        out.push(k);
      });
      return out;
    }
    function kits(src, keyLen) {
      const out = {};
      if (src && typeof src === 'object') Object.keys(src).slice(0, 2000).forEach((id) => { const k = kit(src[id]); if (k) out[String(id).slice(0, keyLen)] = k; });
      return out;
    }
    function normalize(raw) {
      const p = raw && typeof raw === 'object' ? raw : {};
      const art = {};
      if (p.art && typeof p.art === 'object') Object.keys(p.art).slice(0, 300).forEach((a) => {
        const x = p.art[a] || {}, c = Number(x.c);
        art[String(a).slice(0, 80)] = { n: String(x.n || '').slice(0, 80), u: String(x.u || '').slice(0, 20), c: c > 0 ? r4(c) : null };
      });
      const channels = {};
      Object.entries(kits(p.channels, 24)).forEach(([k, v]) => { channels[chKey(k)] = v; });
      return { on: p.on === true, smart: p.smart === true, all: p.all === true, at: +p.at || 0, channels, cats: kits(p.cats, 80), items: kits(p.items, 80), byItem: kits(p.byItem, 80), art };
    }
    /* Le canal d'une vente pour ces règles, ou null quand elle ne prend rien.
     * Restaurant : seul ce qui sort du commerce. Boutique (`all`) : chaque
     * vente part dans un sac ; la vente au comptoir se range sous « magasin »,
     * et les ventes antérieures saisies à la main ne prennent rien. */
    function chanOf(r, c) {
      const k = chKey(c);
      if (r && r.all) return k === 'historique' ? null : (STAYS[k] ? 'magasin' : k);
      return leaves(c) ? k : null;
    }
    const rules = () => normalize((store.get() || {}).packaging);
    /* Ce qu'UNE vente emporte : { order, items } (listes { a, q }), vide quand
     * elle reste sur place. `lines` : celles du ticket (record-sale.js) ou les
     * lignes du registre de KiwiCost (itemId, qty). Une part d'addition
     * divisée (split.index > 0) ne reprend pas le sac de la commande. */
    function forSale(r, sale) {
      const none = { order: [], items: [], units: 0 };
      const ch = r && r.on && sale ? chanOf(r, sale.channel) : null;
      if (ch == null) return none;
      const items = new Map(), order = new Map();
      const add = (m, a, q) => m.set(a, q3((m.get(a) || 0) + q));
      let units = 0;
      (Array.isArray(sale.lines) ? sale.lines : []).forEach((l) => {
        if (!l || SKIP[String(l.kind || '').toLowerCase()]) return;
        const qty = Math.max(0, Number(l.qty != null ? l.qty : l.quantity) || 0);
        if (!(qty > 0)) return;
        units += qty;
        (r.byItem[String(l.itemId || l.id || '')] || []).forEach((e) => add(items, e.a, e.q * qty));
      });
      const part = sale.split && Number(sale.split.index) > 0;
      const n = sale.orders != null ? Math.max(0, Number(sale.orders) || 0) : 1;
      if (units > 0 && !part) (r.channels[ch] || r.channels['*'] || []).forEach((e) => {
        add(order, e.a, e.q * n * (r.smart && e.per ? Math.max(1, Math.ceil(units / n / e.per)) : 1));
      });
      const list = (m) => Array.from(m, ([a, q]) => ({ a, q })).filter((x) => x.q > 0);
      return { order: list(order), items: list(items), units };
    }
    /* Le coût d'une liste au coût figé de chaque article ; `missing` compte
     * les articles sans prix (le reste est quand même compté). */
    function costOf(r, list) {
      let total = 0, missing = 0;
      (list || []).forEach((x) => { const c = r && r.art[x.a] && r.art[x.a].c; if (c > 0) total += c * x.q; else missing++; });
      return { total: r2(total), missing };
    }
    /* Catégories et exceptions → une liste par plat ; le coût de chaque
     * article tel que le stock le dit aujourd'hui. menu : [{ id, cat }],
     * articles : [{ id, name, unit, costPerUnit }]. */
    function compile(raw, menu, articles) {
      const r = normalize(raw), byItem = {};
      (menu || []).forEach((m) => {
        const id = m && String(m.id || ''); if (!id) return;
        const k = Object.prototype.hasOwnProperty.call(r.items, id) ? r.items[id] : (r.cats[String(m.cat || '')] || []);
        if (k.length) byItem[id] = k;
      });
      const used = new Set();
      [r.channels, r.cats, r.items].forEach((m) => Object.values(m).forEach((k) => k.forEach((e) => used.add(e.a))));
      const byId = new Map((articles || []).map((x) => [String(x && x.id), x]));
      const art = {};
      used.forEach((a) => {
        const x = byId.get(a), c = x ? Number(x.costPerUnit) : NaN;
        art[a] = x ? { n: String(x.name || a).slice(0, 80), u: String(x.unit || '').slice(0, 20), c: c > 0 ? r4(c) : null } : (r.art[a] || { n: a, u: '', c: null });
      });
      return Object.assign(r, { byItem, art });
    }
    return { leaves, chanOf, normalize, rules, forSale, costOf, compile };
  })();

  /* La marge pas à pas (ventes HT − marchandises − emballages − commissions)
   * se calcule dans KiwiChargesEngine.steps, sur le registre d'ici. charges.js
   * la branche par useCharges : KiwiCost ne lit pas le calcul des charges, et
   * sans lui steps() rend null (la tuile dit « · », elle n'invente rien). */
  let charges = null;
  /* refunds : le registre KiwiRefunds (un tableau), comme « Analyse du menu »
   * (restaurant-menu-workspace.js › menuLedger). Sans lui, le tiroir disait
   * « dont remboursements » sur des ventes jamais remboursées. */
  const steps = (sales, from, to, refunds) => (charges && typeof charges.steps === 'function'
    ? charges.steps(ledger(sales, { from, to, refunds: Array.isArray(refunds) ? refunds : (refunds && refunds.refunds) || [] })) : null);
  /* Le seuil de rentabilité du mois, léger (sans la fiabilité du rythme) :
   * la tuile « Seuil du mois » de l'accueil (dateRange.js). null tant que
   * charges.js ne l'a pas branché, ou que les charges ne sont pas saisies. */
  const progress = () => (charges && typeof charges.progress === 'function' ? charges.progress() : null);
  window.KiwiCost = {
    of, coverage, ledger, summarize, marginOf, basis, netOf, steps, progress,
    packaging: PACK,
    useCharges: (p) => { charges = p || null; notify(); },
    setItemCost, removeRecipe, itemCost, listMissing,
    doc: () => store.get(), onShelf: (id) => { try { return !!(id && window.KiwiBoutiqueCatalog && window.KiwiBoutiqueCatalog.getProduct(String(id))); } catch (_) { return false; } },
    store,
    subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
})();
