/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · LANGUE DE LA CAISSE — window.KiwiCaisseLang
 * ---------------------------------------------------------------------------
 * Le tableau de bord parle trois langues depuis toujours (assets/i18n.js, 129
 * `data-i18n` dans dashboard.html). La caisse, zéro. Un commerçant pouvait
 * choisir sa langue au bureau et retrouver son comptoir en français, alors que
 * c'est AU COMPTOIR que la langue compte : la personne qui tient la caisse
 * n'est pas toujours celle qui a signé le contrat.
 *
 * ── Pourquoi pas le motif `data-i18n` du tableau de bord ──────────────────
 * Là-bas les libellés sont dans le HTML, on peut les baliser. Ici l'écrasante
 * majorité des textes est FABRIQUÉE en JavaScript, à chaque rendu, dans des
 * gabarits (`renderGrid`, `renderTicket`, `renderPromos`…). Baliser voudrait
 * dire réécrire quinze fichiers de caisse et rebaliser chaque nouvelle ligne
 * pour toujours — un travail qui se défait tout seul à la première évolution.
 *
 * On prend donc le français comme CLÉ. C'est déjà la langue de référence du
 * dépôt : ce qui est écrit dans le code est la version française, mot pour mot.
 * Un balayage des nœuds de texte après chaque rendu remplace ce qu'il
 * reconnaît, et laisse le reste tel quel.
 *
 * ── Ce que ça implique, dit franchement ───────────────────────────────────
 * Une phrase absente du dictionnaire reste en français. C'est volontaire : un
 * écran à moitié traduit reste utilisable, un écran traduit à moitié FAUX ne
 * l'est pas. Le dictionnaire couvre le rail, l'écran de vente, le ticket, les
 * promotions et les écrans que touche une caissière ; les profondeurs de
 * l'inventaire et les quatorze autres métiers se complètent au fil de l'usage.
 *
 * Ce qui n'est JAMAIS traduit : les données du commerçant. Les noms d'articles,
 * de clientes, les montants, les codes-barres ne traversent pas le
 * dictionnaire — on ne remplace qu'une correspondance EXACTE avec une phrase
 * d'interface connue.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY = 'kiwiCaisseLang';
  var LANGS = [
    { id: 'fr', code: 'FR', label: 'Français', dir: 'ltr' },
    { id: 'en', code: 'EN', label: 'English', dir: 'ltr' },
    { id: 'ar', code: 'ع', label: 'العربية', dir: 'rtl' },
  ];

  /* ───────────────────────── les mots ─────────────────────────
     Les traductions vivent dans assets/caisse-lang-words.js. Une caisse en
     français n'en lit aucune, et c'était son plus gros fichier (136 Ko sur
     1 891 à la première ouverture) : kiwi-caisse.html les demande avec la page
     quand la langue enregistrée est l'anglais ou l'arabe, set() les demande au
     premier changement de langue. Sans elles la caisse reste en français, elle
     ne casse pas. */
  var DICT = {}, VERTICAL_DICT = {}, verticalCache = {}, holes = {};

  /* ───────────────────────── les dates ─────────────────────────
     Une date n'est pas une phrase, c'est un GABARIT À JETONS : « jeu. 30 juil. »
     n'apparaîtra jamais deux fois de suite, aucune clé fixe ne peut l'attraper,
     et il y en a 366 par an. On traduit donc les jetons — le jour, le mois —
     et on laisse le nombre à sa place.

     Les mois sont ceux du Maroc (يوليوز, غشت, شتنبر…), pas ceux du Levant : une
     caissière de Casablanca ne lit pas « تموز ». Et ces jetons vivent à part du
     dictionnaire : « mai » est aussi un mot, et une robe appelée « Mai » ne doit
     pas devenir un mois parce qu'elle passe dans le même balayage. */
  var DATES = {
    en: {
      'lun.': 'Mon', 'mar.': 'Tue', 'mer.': 'Wed', 'jeu.': 'Thu',
      'ven.': 'Fri', 'sam.': 'Sat', 'dim.': 'Sun',
      'janv.': 'Jan', 'févr.': 'Feb', 'mars': 'Mar', 'avr.': 'Apr',
      'mai': 'May', 'juin': 'Jun', 'juil.': 'Jul', 'août': 'Aug',
      'sept.': 'Sep', 'oct.': 'Oct', 'nov.': 'Nov', 'déc.': 'Dec',
      'auj.': 'today', 'hier': 'yesterday', 'demain': 'tomorrow',
      /* En toutes lettres : l'en-tête de la clôture écrit « Lundi 12 octobre ». */
      'Lundi': 'Monday', 'Mardi': 'Tuesday', 'Mercredi': 'Wednesday', 'Jeudi': 'Thursday',
      'Vendredi': 'Friday', 'Samedi': 'Saturday', 'Dimanche': 'Sunday',
      'janvier': 'January', 'février': 'February', 'avril': 'April', 'juillet': 'July',
      'septembre': 'September', 'octobre': 'October', 'novembre': 'November', 'décembre': 'December',
    },
    ar: {
      'lun.': 'الاثنين', 'mar.': 'الثلاثاء', 'mer.': 'الأربعاء', 'jeu.': 'الخميس',
      'ven.': 'الجمعة', 'sam.': 'السبت', 'dim.': 'الأحد',
      'janv.': 'يناير', 'févr.': 'فبراير', 'mars': 'مارس', 'avr.': 'أبريل',
      'mai': 'ماي', 'juin': 'يونيو', 'juil.': 'يوليوز', 'août': 'غشت',
      'sept.': 'شتنبر', 'oct.': 'أكتوبر', 'nov.': 'نونبر', 'déc.': 'دجنبر',
      'auj.': 'اليوم', 'hier': 'أمس', 'demain': 'غدًا',
      'Lundi': 'الاثنين', 'Mardi': 'الثلاثاء', 'Mercredi': 'الأربعاء', 'Jeudi': 'الخميس',
      'Vendredi': 'الجمعة', 'Samedi': 'السبت', 'Dimanche': 'الأحد',
      'janvier': 'يناير', 'février': 'فبراير', 'avril': 'أبريل', 'juillet': 'يوليوز',
      'septembre': 'شتنبر', 'octobre': 'أكتوبر', 'novembre': 'نونبر', 'décembre': 'دجنبر',
    },
  };
  /* Le garde-fou : on ne remplace un jeton que si le segment RESSEMBLE à une
     date de bout en bout — jour, quantième, mois, heure, rien d'autre. */
  /* Les jours en toutes lettres portent leur majuscule (c'est ainsi que la
     caisse les écrit) : « lundi » minuscule dans un nom d'article ne bouge pas. */
  var DATE_LIKE = new RegExp(
    '^(?:(lun|mar|mer|jeu|ven|sam|dim)\\.|auj\\.|hier|demain|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)?\\s*' +
    '(?:\\d{1,2})?\\s*' +
    '(?:(janv|févr|avr|juil|sept|oct|nov|déc)\\.|mars|mai|juin|août|janvier|février|avril|juillet|septembre|octobre|novembre|décembre)?\\s*' +
    /* « mer. 21 oct., 06:03 » : la liste Vendus de la boutique met une virgule
       avant l'heure. */
    ',?\\s*(?:\\d{1,2}:\\d{2})?$');
  var DATE_TOK = /(lun|mar|mer|jeu|ven|sam|dim|janv|févr|avr|juil|sept|oct|nov|déc|auj)\.|\b(mars|mai|juin|août|hier|demain|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche|janvier|février|avril|juillet|septembre|octobre|novembre|décembre)(?![A-Za-zÀ-ÿ])/g;

  /* ───────────────────────── état ───────────────────────── */
  var cur = 'fr';
  try { var saved = localStorage.getItem(KEY); if (LANGS.some(function (l) { return l.id === saved; })) cur = saved; } catch (_) {}
  var subs = [];

  // Specialist vocabulary only applies while that till is active. In other
  // tills, words such as garment colours may be merchant data.
  // A page without the dispatcher, or with a partial one, keeps the shared words.
  function activeTill() {
    var d = window.KiwiPosDispatch;
    try { return d && typeof d.current === 'function' ? d.current() : null; } catch (_) { return null; }
  }
  function dict() {
    if (!DICT[cur]) return null;
    var id = activeTill();
    if (!VERTICAL_DICT[id]) return DICT[cur];
    var key = id + ':' + cur;
    return verticalCache[key] || (verticalCache[key] = Object.assign({}, DICT[cur], VERTICAL_DICT[id][cur]));
  }
  function t(fr) { var d = dict(); return (d && d[fr]) || fr; }

  /* La phrase d'origine, retenue nœud par nœud. Sans elle, revenir au français
     serait impossible sur tout ce que la caisse n'a pas redessiné entre-temps :
     le texte anglais aurait écrasé la seule copie du français. Une WeakMap pour
     que les nœuds jetés par un re-rendu disparaissent avec leur souvenir. */
  var origText = new WeakMap();
  var origAttr = new WeakMap();

  // Un nombre, éventuellement écrit avec des séparateurs de milliers.
  var NUM = /\d[\d\s\u202f\u00a0.,]*\d|\d/g;
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, SVG: 1, CANVAS: 1 };

  /* ───────────────── les montants, en arabe ─────────────────
     « 4 785 MAD » s'affichait « MAD 4 785 », et « −1 115 MAD » devenait
     « MAD 1 115− ». Ce n'est pas une faute de traduction, c'est l'algorithme
     bidirectionnel : l'espace entre le nombre et la devise est un caractère
     NEUTRE, il revient donc au sens du paragraphe (l'arabe), et la séquence se
     coupe en deux morceaux que l'affichage remet de droite à gauche.

     La parade se pose sur le texte, pas sur des classes CSS : une règle nommée
     ne protège que ce qu'elle nomme, et il y a quinze métiers. On entoure chaque
     montant de U+2066 / U+2069 — deux caractères invisibles qui disent « ceci
     est un îlot latin, garde-le tel quel ». Sans effet en français ni en
     anglais : l'isolement n'est posé que si la langue s'écrit à l'envers. */
  var LRI = '\u2066', PDI = '\u2069';
  /* Le préfixe latin collé au nombre fait partie de l'îlot : « MM-1208 » est
     UN code de ticket, pas un « MM » suivi d'un « −1208 ». Isolé en deux
     morceaux, il s'affichait « 1208MM- » sur le ticket. Sans tiret aussi : « T8 » (lu « 8T »), la référence « 261201-0047-TF » garde son suffixe, l'heure « 02h » son h. */
  /* Le trait d'union INTERNE — celui qui est collé des deux côtés à un chiffre —
     appartient lui aussi à l'îlot. « 1985-04-12 » découpé en trois morceaux se
     relisait « -12-041985 » sur la date de naissance d'une fiche cliente. Un
     tiret suivi d'une espace, lui, reste dehors : c'est une ponctuation. La barre aussi : « 5/8 » en deux îlots se lisait « 8/5 » (chambres, pièces prêtes). */
  var AMOUNT = /(?:\b[A-Za-z]{1,8}-?)?[-\u2212+]?\d(?:[\d\s\u202f\u00a0.,:]|[-/](?=\d))*(?:-[A-Z]{1,4}(?![A-Za-z]))?(?:MAD|DH|dh|%|pts|(?:h(?:\d\d)?|kg|g|cl|ml|[lL]|cm|mm|min)(?![A-Za-z]))?/g;
  /* Un nom qui porte un nombre (« Boutique 24 », « Coca 33cl », « Levi's 501 ») est déjà un seul mot latin : isolé à part, le
     nombre passait devant lui (« 24 Boutique », l'enseigne en tête du menu, 25 déc. 2026). Un montant, un nombre suivi d'arabe
     (« Abaya Nour 3 قطع ») gardent leur îlot. */
  var NAMED = /[A-Za-z\u00c0-\u024f][ \u00a0\u202f'’.&-]*$/, NOT_NAMED = /^[-\u2212+]|(?:MAD|DH|dh|%|pts)$/, THEN_ARABIC = /^\s*[\u0600-\u06ff]/;
  function isolate(s) {
    /* On repart toujours d'un texte nu. Le balayage rejoue à chaque rendu de la
       caisse — une vente, un scan, un changement de rayon — et empiler les
       marques ferait grossir le nœud d'un caractère invisible par frappe. */
    if (s.indexOf(LRI) >= 0 || s.indexOf(PDI) >= 0) s = s.replace(/[\u2066\u2069]/g, '');
    /* « 11:00 → 19:00 », « Table 3 → Rania » se lisent de droite à gauche : la flèche se retourne avec eux, seule dans son nœud aussi
       (« Addition 200 » → « 180 »). En tête de phrase, c'est un retour (« → رجوع ») : elle reste. */
    if (s.indexOf('←') < 0) s = s.replace(/(\S\s*)→/g, '$1←').replace(/^(\s*)→(\s*)$/, '$1←$2');
    /* Un signe EN T\u00caTE s\u00e9par\u00e9 par une espace (\u00ab + 5 848 MAD \u00bb, \u00ab \u2212 8 MAD \u00bb :
       c'est ainsi que la cl\u00f4ture \u00e9crit ses lignes de tiroir et ses \u00e9carts)
       appartient au montant. Laiss\u00e9 dehors, il passait de l'autre c\u00f4t\u00e9 du
       nombre : \u00ab 5 848 MAD + \u00bb. Seulement en t\u00eate : au milieu d'une phrase,
       \u00ab 3 - 4 \u00bb reste une ponctuation. */
    var lead = /^([-\u2212+][ \u00a0\u202f])(?=\d)/.exec(s);
    if (lead) s = s.slice(lead[1].length);
    var out = s.replace(AMOUNT, function (m0, at) {
      var core = m0.replace(/\s+$/, ''), after = s.slice(at + core.length);       // l'espace de fin reste dehors
      if (!NOT_NAMED.test(core) && !THEN_ARABIC.test(after) && (/^[A-Za-z\u00c0-\u024f]/.test(after) || NAMED.test(s.slice(0, at)))) return m0;
      return core ? LRI + core + PDI + m0.slice(core.length) : m0;
    });
    if (lead) out = out.charAt(0) === LRI ? LRI + lead[1] + out.slice(1) : lead[1] + out;
    return out;
  }
  function isRtl() {
    var l = LANGS.filter(function (x) { return x.id === cur; })[0];
    return !!l && l.dir === 'rtl';
  }

  // `tagName` garde sa casse sur les éléments SVG ('svg', pas 'SVG') : sans le
  // passage en majuscules, tout l'intérieur des icônes serait balayé.
  var tag = function (n) { return String(n.tagName || '').toUpperCase(); };
  function skipped(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (SKIP_TAGS[tag(n)]) return true;
      if (n.hasAttribute && n.hasAttribute('data-nolang')) return true;
    }
    return false;
  }

  function applyText(node) {
    var had = origText.has(node);
    var fr = had ? origText.get(node) : node.nodeValue;
    // Une phrase peut être entourée d'espaces / retours à la ligne dans le
    // gabarit ; on traduit le cœur et on remet l'habillage tel quel, sinon la
    // mise en page bouge à chaque changement de langue.
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(fr);
    var core = m[2];
    if (!core) return;
    var hit = translateCore(core);
    var out = hit == null ? fr : (m[1] + hit + m[3]);
    /* L'isolement des montants s'applique APRÈS la traduction et sur TOUS les
       nœuds — y compris ceux que le dictionnaire ne connaît pas. Un prix
       d'article est une donnée du commerçant : elle n'est pas traduite, mais
       elle doit quand même s'afficher à l'endroit. */
    if (isRtl()) out = isolate(out);
    if (!had && out !== fr) origText.set(node, fr);
    if (node.nodeValue !== out) node.nodeValue = out;
  }

  /* Une phrase d'interface se présente rarement seule dans son nœud : le code
     écrit `Encaisser · ${total}`, `3 articles`, `Ticket · MM-1208 · par Rania`.
     Un dictionnaire qui n'accepte que la correspondance exacte laisse tout ça
     en français — et ce sont précisément les libellés les plus regardés.
     Deux découpes, toutes deux prudentes : on ne réécrit QUE si un morceau a
     réellement été reconnu, et les morceaux inconnus (montants, numéros de
     ticket, noms) traversent intacts. */
  function translateCore(core) {
    var d = dict();
    if (!d) return null;
    if (d[core]) return d[core];

    /* Un morceau qui COMMENCE par le séparateur : la fiche d'un article écrit
       « · stock par taille en direct » dans son propre nœud, après le nom.
       Sans cette découpe, la phrase connue restait en français. */
    var lead = /^·\s+/.exec(core);
    if (lead) {
      var rest = translateCore(core.slice(lead[0].length));
      return rest == null ? null : lead[0] + rest;
    }
    /* Et l'inverse : une option de liste écrite « · Même imprimante que la
       caisse · » arrive, une fois découpée, avec son séparateur de fin. */
    var tail = /\s+·$/.exec(core);
    if (tail) {
      var head = translateCore(core.slice(0, tail.index));
      return head == null ? null : head + tail[0];
    }

    if (core.indexOf(' + ') >= 0) {
      var services = core.split(' + ');
      if (services.every(function (part) { return !!d[part]; })) {
        return services.map(function (part) { return d[part]; }).join(' + ');
      }
    }

    // 1 · segments séparés par « · » — la ponctuation maison de la caisse.
    if (core.indexOf(' · ') >= 0) {
      /* Une phrase du dictionnaire qui porte elle-même « · » (« Commande {x}
         envoyée en cuisine · paiement en attente ») passe avant ses morceaux :
         traduits un par un, ils disent parfois autre chose, ou à moitié. */
      var whole = translateSegment(core, d, true);
      if (whole != null) return whole;
      var any = false;
      var parts = core.split(' · ').map(function (seg) {
        var s2 = translateSegment(seg, d);
        if (s2 != null) { any = true; return s2; }
        return seg;
      });
      if (any) return parts.join(' · ');
    }
    return translateSegment(core, d);
  }

  /* Le gabarit à trous. La caisse écrit « Se termine dans 3 jours », « Il en
     reste 5 ou moins », « 20 articles concernés » — le nombre est au milieu,
     donc aucune clé fixe ne peut les attraper. On remplace chaque nombre par
     {n}, on cherche le gabarit, et on remet les nombres dans l'ordre.
     Le sens de la phrase peut déplacer le trou d'une langue à l'autre, c'est
     exactement pourquoi la traduction porte ses propres {n}. */
  function translateSegment(seg, d, whole) {
    if (d[seg]) return d[seg];
    var nums = [], i = 0;
    var tpl = seg.replace(NUM, function (m0) { nums.push(m0); return '{n}'; });
    if (nums.length && d[tpl]) return d[tpl].replace(/\{n\}/g, function () { return nums[i] != null ? nums[i++] : ''; });
    if (whole) return translateHole(seg, d, true);   // la phrase entière, avant ses morceaux séparés par « · »

    /* Un segment, éventuellement précédé d'un nombre : « 3 articles »,
       « 12 400 pts ». Le nombre reste tel quel — il n'a pas de traduction, et le
       toucher casserait les milliers. */

    // Repli : un nombre EN TÊTE suivi d'un mot connu (« 2 articles »).
    var m = /^([\d][\d\s\u202f\u00a0.,]*)\s(.+)$/.exec(seg);
    if (m && d[m[2]]) return m[1] + ' ' + d[m[2]];

    /* Une phrase d'interface qui encadre une DONNÉE : « par Salma »,
       « Imprimante « Cuisine » enregistrée », « Ticket test envoyé (Bar) ».
       La clé porte son propre {x} — la donnée traverse sans être lue, et une
       langue qui préfère mettre le nom devant peut le faire. */
    var hole = translateHole(seg, d);
    if (hole != null) return hole;

    // Une date : des jetons, pas une phrase.
    return translateDate(seg);
  }

  /* Les clés à trou {x}, rangées par leur premier mot. Le balayage passe sur
     chaque nœud de la caisse à chaque rendu : on ne parcourt donc pas tout le
     dictionnaire, on ne regarde que les gabarits qui commencent par le même
     mot que le segment. Construit une fois par langue, quand les mots sont là
     (words() l'efface à leur arrivée).
     Une clé qui COMMENCE par {x} n'a pas de mot d'ancrage : elle va dans une
     courte liste à part, lue par la FIN du segment, et seulement si cette fin
     est une vraie phrase (une virgule ou une espace, puis sept caractères au
     moins). C'est la forme des toasts de la boutique : « Caftan Fassi · M,
     sur le ticket », où le nom de l'article vient avant la phrase. */
  /* Les gabarits qui ne se lisent pas par leur premier mot — ceux qui
     COMMENCENT par la donnée (« {x}, sur le ticket ») et ceux qui portent aussi
     un nombre (« {x} émis, {n} MAD ») — deviennent une expression régulière,
     compilée une fois par langue. Le nombre suit la même définition que le
     gabarit {n} ordinaire ; la donnée garde ses lettres telles quelles. */
  var RX = '\u0000rx', DOT = '\u0000dot';   // DOT : les gabarits qui portent eux-mêmes « · »
  var NUM_SRC = '(\\d[\\d\\s\\u202f\\u00a0.,]*\\d|\\d)';
  function escRx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function holeIndex(d) {
    var id = activeTill();
    var cacheKey = (id || '') + ':' + cur;
    if (holes[cacheKey]) return holes[cacheKey];
    var idx = Object.create(null);
    Object.keys(d).forEach(function (k) {
      var at = k.indexOf('{x}');
      if (at < 0) return;
      var multi = k.indexOf('{x}', at + 3) >= 0;
      var pre = k.slice(0, at), suf = k.slice(at + 3);
      var dot = k.indexOf(' · ') >= 0;
      /* Un premier mot collé à la donnée (« N°{x} reprise ») n'est pas un mot
         d'ancrage : dans la phrase écrite, il se lit « N°3 ». */
      if (multi || dot || at === 0 || k.indexOf('{n}') >= 0 || !/\s/.test(pre)) {
        /* Sans mot d'ancrage, la fin doit être une vraie phrase : une virgule
           ou une espace, puis sept caractères au moins hors nombres. Sinon
           chaque nom d'article deviendrait candidat. */
        if (at === 0 && !(suf.replace(/\{n\}/g, '').length >= 7 && /^[,\s]/.test(suf))) return;
        var order = [];
        var src = k.split(/(\{x\}|\{n\})/).map(function (part) {
          if (part === '{x}') { order.push('x'); return '([\\s\\S]+?)'; }
          if (part === '{n}') { order.push('n'); return NUM_SRC; }
          return escRx(part);
        }).join('');
        (idx[dot ? DOT : RX] = idx[dot ? DOT : RX] || []).push({ rx: new RegExp('^' + src + '$'), order: order, key: k, pre: k.split(/\{[nx]\}/)[0], suf: k.split(/\{[nx]\}/).pop(), digits: k.indexOf('{n}') >= 0 });
        return;
      }
      var w = pre.split(/\s/)[0];
      (idx[w] = idx[w] || []).push({ pre: pre, suf: suf, key: k });
    });
    // Le gabarit le plus long d'abord : « Imprimante du poste {x} » avant « Imprimante {x} ».
    Object.keys(idx).forEach(function (w) {
      if (w === RX || w === DOT) idx[w].sort(function (a, b) { return b.key.length - a.key.length; });
      else idx[w].sort(function (a, b) { return (b.pre.length + b.suf.length) - (a.pre.length + a.suf.length); });
    });
    return (holes[cacheKey] = idx);
  }
  /* « Paiement non enregistré » n'est pas « {x} enregistré » : avalée par le trou,
     la négation disparaissait et la caisse annonçait le contraire. */
  var NEGATED = /(?:^|\s)(?:non|pas|jamais)$|(?:^|\s)n(?:e\s|['’]).*\splus$|^(?:aucune?|rien)(?:\s|$)/i;
  function fillHole(d, key, x) {
    /* Le trou garde la donnée telle quelle, sauf si c'est une date entière
       (« dernière vente 20 oct. ») : ses jetons de jour et de mois suivent. */
    var xd = translateDate(x);
    /* Une donnée qui est elle-même une phrase connue (« Étiquette »,
       « Fiche cliente », « 3 étiquettes ») suit la langue ; un nom d'article
       ne correspond à aucune clé et passe tel quel. Le segment est toujours
       plus court que celui qui le contient : la récursion s'arrête. */
    if (xd == null) xd = translateCore(x);
    return d[key].replace('{x}', xd != null ? xd : x);
  }
  function translateHole(seg, d, whole) {
    var idx = holeIndex(d);
    var list = whole ? null : idx[seg.split(/\s/)[0]];
    if (list) {
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        if (seg.length > t.pre.length + t.suf.length && seg.startsWith(t.pre) && seg.endsWith(t.suf)) {
          var data = seg.slice(t.pre.length, seg.length - t.suf.length);
          if (!NEGATED.test(data)) return fillHole(d, t.key, data);
        }
      }
    }
    var rxs = idx[whole ? DOT : RX];
    if (!rxs) return null;
    var hasDigit = /\d/.test(seg);
    for (var j = 0; j < rxs.length; j++) {
      var r = rxs[j];
      if (r.digits && !hasDigit) continue;
      if ((r.pre && !seg.startsWith(r.pre)) || (r.suf && !seg.endsWith(r.suf))) continue;
      var m = r.rx.exec(seg);
      if (!m) continue;
      var xs = [], nums = [];
      for (var g = 0; g < r.order.length; g++) { if (r.order[g] === 'x') xs.push(m[g + 1]); else nums.push(m[g + 1]); }
      if (xs.some(function (x) { return NEGATED.test(x); })) continue;
      var q = 0;
      var out = xs.length === 1 ? fillHole(d, r.key, xs[0]) : d[r.key].replace(/\{x\}/g, function () {
        var value = xs[q++];
        var date = translateDate(value);
        return date == null ? value : date;
      });
      q = 0;
      return out.replace(/\{n\}/g, function () { return nums[q] != null ? nums[q++] : ''; });
    }
    return null;
  }

  /* On ne touche aux jetons de date QUE si le segment RESSEMBLE de bout en bout
     à une date. « mai » tout seul dans un nom d'article n'est pas un mois ;
     « sam. 14:32 » en est une. Le garde-fou est le motif, pas le mot. */
  /* « mercredi 21 octobre » : le rail de la caisse restaurant écrit le jour en
     minuscule. Un jour seul en minuscule reste ce qu'il est (un article peut
     s'appeler « lundi ») ; suivi d'un quantième et d'un mois, c'est une date,
     et on la lit comme celle qui porte sa majuscule. */
  var LOWER_DAY = /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(\s+\d{1,2}\s+\S+)$/;
  function translateDate(seg) {
    var low = LOWER_DAY.exec(seg);
    if (low) seg = low[1].charAt(0).toUpperCase() + low[1].slice(1) + low[2];
    var tok = DATES[cur];
    if (!tok || !DATE_LIKE.test(seg)) return null;
    var any = false;
    var out = seg.replace(DATE_TOK, function (m0) {
      var v = tok[m0];
      if (v == null) return m0;
      any = true;
      return v;
    });
    return any ? out : null;
  }

  function applyAttrs(el) {
    var store = origAttr.get(el);
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i];
      if (!el.hasAttribute(a)) continue;
      var fr = (store && store[a] != null) ? store[a] : el.getAttribute(a);
      /* La même découpe que le texte : « Encaisser en espèces · F2 »,
         « Note cuisine, Msemen miel ». Une correspondance exacte seule
         laissait en français toute infobulle qui porte un raccourci ou un nom. */
      var hit = fr ? translateCore(fr) : null;
      var out = hit != null ? hit : fr;
      if (out !== fr) {
        if (!store) { store = {}; origAttr.set(el, store); }
        if (store[a] == null) store[a] = fr;
      }
      if (el.getAttribute(a) !== out) el.setAttribute(a, out);
    }
  }

  function sweep(root) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n = root.nodeType === 1 ? root : null;
    if (n) applyAttrs(n);
    while ((n = walker.nextNode())) {
      if (n.nodeType === 3) { if (!skipped(n.parentElement)) applyText(n); }
      else if (!SKIP_TAGS[tag(n)]) applyAttrs(n);
    }
  }

  /* ───────────────────────── le repeint ─────────────────────────
     La caisse redessine sans arrêt (une vente, un scan, un changement de
     rayon). On réagit aux mutations, mais DÉBRANCHÉ pendant notre propre
     passage : sinon chaque traduction déclencherait une nouvelle observation,
     et on tournerait en rond au lieu de vendre. */
  var obs = null, pending = false;
  /* Coalesce mutations within the current task, before another click or paint
     can observe untranslated amounts. A timer allowed the same voucher to be
     read once with bidi isolation and once without it after reopening. Promise
     jobs also run in background tabs, where animation frames are suspended. */
  function schedule() {
    if (pending || cur === 'fr') return;
    pending = true;
    Promise.resolve().then(function () { pending = false; run(document.body); });
  }
  function run(root) {
    if (obs) obs.disconnect();
    try { sweep(root); } catch (_) {}
    if (obs && cur !== 'fr') obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function watch() {
    if (obs || typeof MutationObserver === 'undefined') return;
    obs = new MutationObserver(schedule);
    if (cur !== 'fr') obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function paintDir() {
    var l = LANGS.filter(function (x) { return x.id === cur; })[0] || LANGS[0];
    var el = document.documentElement;
    el.setAttribute('lang', cur);
    /* L'arabe s'écrit de droite à gauche, et une caisse n'est pas un texte :
       ce sont des colonnes, un rail, un ticket. `dir` retourne les
       dispositions en flex et en grille toutes seules. Ce qui est positionné
       en dur (`left`/`right`) ne suit pas — c'est la limite connue de ce
       premier passage, et elle se corrige règle par règle. */
    el.setAttribute('dir', l.dir);
    document.body.classList.toggle('kiwi-rtl', l.dir === 'rtl');
  }

  /* Le premier passage à l'anglais ou à l'arabe attend ses mots (un fichier que
     le service worker garde déjà) pour changer textes et sens d'un seul coup :
     pas d'écran à l'envers en français entre les deux. Le résultat s'attend :
     un menu qui se repeint dans la nouvelle langue attend la promesse. Si les
     mots n'arrivent pas, la langue change quand même, et le prochain choix ou
     le prochain chargement les redemande. */
  var asked = null, wanted = cur;   // asked : null, la promesse en cours, ou true quand la réponse est arrivée
  function set(id) {
    if (!LANGS.some(function (x) { return x.id === id; })) return;
    wanted = id;
    if (id !== 'fr' && !DICT[id] && asked !== true) {
      try { localStorage.setItem(KEY, id); } catch (_) {}
      if (!asked) asked = new Promise(function (done) {
        var tag = document.createElement('script');
        tag.src = 'assets/caisse-lang-words.js?v=101';
        tag.onload = tag.onerror = function () { asked = true; set(wanted); asked = null; done(); };
        document.head.appendChild(tag);
      });
      return asked;
    }
    cur = id;
    if (window.KiwiNativeLocale) window.KiwiNativeLocale.set(id);
    try { localStorage.setItem(KEY, id); } catch (_) {}
    paintDir();
    watch();                 // crée l'observateur au premier changement de langue
    run(document.body);      // balaye, puis se remet à l'écoute si on n'est pas en français
    paintPickers();
    /* Le signal du tableau de bord : les pièces du kit relisent leur sens, le repère des onglets suit la page retournée. */
    try { window.dispatchEvent(new CustomEvent('kiwi:langchange', { detail: { lang: cur } })); } catch (_) {}
    subs.forEach(function (fn) { try { fn(cur); } catch (_) {} });
  }

  /* ───────────────────────── le sélecteur ─────────────────────────
     Il prend la place du bouton « Simuler une coupure réseau » : une bascule de
     panne réseau SIMULÉE n'a rien à faire sur le comptoir d'un vrai commerce,
     et l'état réel du réseau est déjà porté, en plus juste, par la pastille de
     synchronisation en bas du rail (assets/caisse-pwa.js).
     On le MASQUE sans le retirer : caisse-pwa.js le clique par programme pour
     répercuter `navigator.onLine` dans chaque métier, et un bouton supprimé
     emporterait avec lui la mise en file hors-ligne des ventes. */
  function pickerHtml() {
    return LANGS.map(function (l) {
      return '<button type="button" class="kcl-it' + (l.id === cur ? ' on' : '') + '"'
        + ' data-kcl="' + l.id + '" lang="' + l.id + '" title="' + l.label + '"'
        /* Le nom commence par le code affiché (« FR · Français ») : la commande
           vocale dit ce qu'elle voit (axe, label-content-name-mismatch). */
        + ' aria-label="' + (l.label.indexOf(l.code) >= 0 ? l.label : l.code + ' · ' + l.label) + '" aria-pressed="' + (l.id === cur) + '" data-nolang>'
        + l.code + '</button>';
    }).join('');
  }
  function paintPickers() {
    Array.prototype.forEach.call(document.querySelectorAll('.kcl'), function (p) {
      Array.prototype.forEach.call(p.querySelectorAll('[data-kcl]'), function (b) {
        var on = b.getAttribute('data-kcl') === cur;
        b.classList.toggle('on', on);
        if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
      });
    });
  }
  function netButtons() {
    return Array.prototype.slice.call(document.querySelectorAll(
      'button[title="Simuler une coupure réseau"], button[data-kiwi-real-net], button.bq-net, button[class$="-net"]'));
  }
  function makePicker() {
    var box = document.createElement('div');
    box.className = 'kcl';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Langue');
    box.setAttribute('data-nolang', '');
    box.innerHTML = pickerHtml();
    box.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-kcl]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var selected = b.getAttribute('data-kcl');
      try { if (document.documentElement.classList.contains('kiwi-native')) localStorage.setItem('kiwiNativeLocale', selected); } catch (_) {}
      set(selected);
    });
    return box;
  }
  function graft() {
    netButtons().forEach(function (net) {
      var host = net.parentElement;
      if (!host || host.querySelector('.kcl')) return;
      host.insertBefore(makePicker(), net);
      net.classList.add('kcl-hidden-net');
    });
    /* Un métier sans bouton réseau (la caisse « autre ») déclare l'emplacement
       du sélecteur lui-même : <div data-kcl-host>. Même pastille, même clic. */
    Array.prototype.forEach.call(document.querySelectorAll('[data-kcl-host]'), function (host) {
      if (host.querySelector('.kcl')) return;
      host.appendChild(makePicker());
    });
  }

  function css() {
    if (document.getElementById('kcl-css')) return;
    var st = document.createElement('style');
    st.id = 'kcl-css';
    st.textContent = [
      /* Le bouton de panne simulée sort de l'écran mais reste dans le document :
         caisse-pwa.js a besoin de pouvoir le cliquer. `visibility` plutôt que
         `display:none` — un élément sans boîte reste cliquable par programme,
         mais autant ne rien changer à sa géométrie interne. */
      '.kcl-hidden-net{position:absolute!important;width:1px;height:1px;overflow:hidden;',
      '  clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;pointer-events:none;}',
      '.kcl{display:flex;gap:3px;padding:3px;border-radius:11px;',
      '  background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);}',
      '.kcl-it{flex:1;min-width:0;padding:6px 0;border:0;border-radius:8px;background:transparent;',
      '  color:rgba(255,255,255,.55);font:inherit;font-size:11.5px;font-weight:600;letter-spacing:.02em;',
      '  cursor:pointer;text-align:center;line-height:1.1;',
      '  transition:background 180ms ease,color 180ms ease;}',
      '.kcl-it:hover{color:rgba(255,255,255,.85);}',
      '.kcl-it.on{background:var(--atlas,#0B6E4F);color:var(--on-atlas, #fff);',
      '  box-shadow:0 1px 6px -2px rgba(11,110,79,.8);}',
      '.kcl-it[lang="ar"]{font-size:14px;line-height:.95;}',
      /* Rail clair (certains métiers) : la même pastille, en négatif. */
      '.bq-rail-foot .kcl,.pos-rail-foot .kcl{background:rgba(255,255,255,.06);}',
      /* RTL — ce que le retournement automatique ne couvre pas. */
      '.kiwi-rtl .kcl-it{letter-spacing:0;}',
      /* Les deux pastilles flottantes d'assets/caisse-pwa.js sont posées en
         coordonnées PHYSIQUES, dans un style en ligne (`left:12px` pour l'état
         réseau, `right:16px` pour l'invite d'installation). `dir` ne retourne
         pas ça : en arabe l'état de synchronisation restait dans le coin
         gauche, du côté que l'œil quitte, pendant que tout le reste avait
         basculé. Le `!important` n'est pas un caprice — il faut battre un style
         en ligne. */
      '.kiwi-rtl #kiwi-net{left:auto!important;right:12px!important;}',
      '.kiwi-rtl #kiwi-install{right:auto!important;left:16px!important;}',
    ].join('');
    document.head.appendChild(st);
  }

  /* ───────────────────────── démarrage ─────────────────────────
     Le rail d'un métier n'existe qu'une fois la caisse déverrouillée, et il est
     reconstruit à chaque montage : on regreffe donc à chaque mutation, comme
     assets/clients-book.js le fait pour son entrée de carnet. */
  var wireT = null;
  function scheduleGraft() {
    if (wireT) return;
    wireT = setTimeout(function () { wireT = null; try { css(); graft(); paintPickers(); } catch (_) {} }, 150);
  }
  function boot() {
    css(); paintDir(); graft(); watch();
    if (DICT[cur]) run(document.body);      // en anglais ou en arabe, words() balaye à l'arrivée des mots
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(scheduleGraft).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  /* Une caisse en anglais ou en arabe reçoit ses mots avec la page. S'ils
     manquent quand tous les scripts ont tourné, set() les redemande une fois,
     et pose la langue de toute façon (sens de lecture, montants isolés). */
  if (document.readyState !== 'complete' && document.addEventListener) document.addEventListener('DOMContentLoaded', function () { if (cur !== 'fr' && !DICT[cur]) set(cur); });

  window.KiwiCaisseLang = {
    get: function () { return cur; },
    set: set,
    /* L'arrivée des traductions (assets/caisse-lang-words.js, et lui seul). */
    words: function (common, tills) {
      DICT = common; VERTICAL_DICT = tills; verticalCache = {}; holes = {};
      if (cur !== 'fr') run(document.body);
    },
    t: t,
    // Exposé pour tools/caisse-lang-test.js : c'est ICI que vit la découpe des
    // phrases interpolées, et une découpe qui se casse ne se voit pas à l'œil —
    // l'écran reste simplement en français.
    tr: function (core) { var r = translateCore(String(core)); return r == null ? String(core) : r; },
    /* Exposé pour la même raison que `tr` : un montant mal isolé s'affiche
       « MAD 4 785 » au lieu de « 4 785 MAD », et ça ne lève aucune erreur —
       c'est juste un prix que la cliente lit de travers au comptoir. */
    bidi: function (s) { return isRtl() ? isolate(String(s)) : String(s); },
    langs: LANGS.slice(),
    dict: function () { return dict(); },
    apply: function (root) { run(root || document.body); },
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
  };
})();
