/* ═══════════════════════════════════════════════════════════════════════════
 * KIWI CUISINE — l'écran du passe
 * ---------------------------------------------------------------------------
 * Ce que le serveur tape au comptoir arrive ici, sur une tablette, en cinq
 * secondes. Jusqu'à cette page il n'y avait aucun chemin : « Envoyer en
 * cuisine » poussait le bon dans un tableau JavaScript de la page de la caisse
 * et l'imprimait — ce qui suppose une imprimante thermique dans la cuisine,
 * qu'on ne vend pas.
 *
 * ── Trois états, et lequel vit où ──────────────────────────────────────────
 * Le serveur connaît `accepted` → `ready` → `served`. La cuisine, elle, a un
 * état de plus : « je l'ai vu, je m'en occupe ». Il vit sur chaque ligne du
 * bon partagé : le bar et la cuisine peuvent donc accepter indépendamment et
 * toutes les tablettes voient immédiatement la même progression. Le petit
 * stockage local plus bas ne sert qu'à lire les anciens services.
 *
 *   accepted + pas encore pris  → « Nouvelles »
 *   accepted + pris ici         → « En préparation »
 *   ready                       → « Au passe »
 *   served                      → sorti du tableau
 *
 * Une commande `pending` — un téléphone client que le comptoir n'a pas encore
 * acceptée — n'apparaît JAMAIS ici. La décision d'accepter appartient au
 * comptoir ; l'afficher en cuisine ferait lancer des plats qu'on refusera.
 *
 * ── Rien ne s'imprime ───────────────────────────────────────────────────────
 * Il n'y a pas de bouton d'impression sur cette page, et c'est un choix de
 * produit : la tablette EST le passe.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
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

  /* Le rythme. 5 s quand tout va bien ; en panne, le sondage s'espace
     (5 → 10 → 20 → 30 s) pour ne pas vider une batterie à frapper un wifi
     mort, et revient à 5 s dès la première réponse. Rien du tout tant que
     l'écran est caché. L'interrupteur « écran cuisine » de /api/config ne
     change presque jamais : une lecture par minute, plus une au retour. */
  var POLL_MS = 5000;
  var POLL_MAX_MS = 30000;
  var CONFIG_POLL_MS = 60000;
  var LATE_S = 900, WARN_S = 480;      // 15 min = en retard, 8 min = ça presse
  var STALE_MS = 6 * 60 * 60 * 1000;  // au-delà, le bon n'appartient plus à ce service
  var COOK_KEY = 'kiwiCuisineCookingV2'; // legacy local fallback; canonical progress now lives per line
  var MUTE_KEY = 'kiwiCuisineMute';

  var S = {
    orders: {},        // id → commande telle que le serveur la donne
    cooking: {},       // id → true, purement local
    mall: false,       // God mode « Mall restaurants » : le client a déjà payé, pas d'étape « Nouvelles »
    since: 0,
    station: 'all',
    stations: [],
    seen: {},
    seenVoids: {},
    live: null,        // null = on n'a pas encore parlé au serveur
    muted: false,
    loaded: false,     // le serveur a répondu au moins une fois dans cette page
    lastOkAt: 0,       // heure du dernier relevé réussi
    snapshotAt: 0,     // tableau repris du stockage, daté de sa dernière synchro
    fails: 0,          // relevés ratés d'affilée (règle l'espacement)
  };

  var $ = function (id) { return document.getElementById(id); };

  /* ── Les trois langues du passe ──────────────────────────────────────────
   * Cet écran était le seul du produit figé en français : `<html lang="fr">`
   * en dur, zéro `data-i18n`, pendant que la salle offre déjà FR/EN/AR depuis
   * son profil. C'était l'écran le plus mal servi par ce choix — une brigade
   * marocaine lit l'arabe plus souvent qu'une clientèle de salle, et c'est
   * elle qui doit décoder « Remise au serveur » à deux mètres, dans la vapeur,
   * en plein coup de feu.
   *
   * Le dictionnaire est ici et non dans assets/i18n.js : ce module capture ses
   * originaux depuis le DOM du tableau de bord et ne couvre pas ces libellés.
   * La caisse a fait le même choix (assets/caisse-lang.js) pour la même raison.
   * ---------------------------------------------------------------------- */
  var LANG_KEY = 'kiwiCuisineLang';
  var LANGS = ['fr', 'en', 'ar'];
  var LANG_LABEL = { fr: 'FR', en: 'EN', ar: 'ع' };
  var DICT = {
    fr: {
      'app.name': 'Cuisine',
      'pair.aria': "Appairer l'écran cuisine",
      'pair.sub': document.documentElement.classList.contains('kiwi-native')
        ? "Sur la caisse, ouvrez Écran cuisine puis touchez « Relier une tablette » (ou créez le code au tableau de bord). Tapez ici les six chiffres, ou scannez le QR."
        : "Sur la caisse, ouvrez Écran cuisine puis touchez « Relier une tablette » (ou créez le code au tableau de bord). Tapez ici les six chiffres, ou scannez le QR.",
      'pair.clear': 'Effacer',
      'pair.ok': 'Valider',
      'pair.err.attempts': document.documentElement.classList.contains('kiwi-native') ? 'Trop d’essais. Réessayez dans un quart d’heure.' : 'Trop d’essais. Réessayez dans un quart d’heure.',
      'pair.err.code': 'Code invalide ou expiré.', 'pair.err.caisse': 'Ce code ouvre une caisse. Pour cet écran, créez un code « Écran cuisine ».', 'pair.err.serveur': 'Ce code ouvre l’app serveur. Pour cet écran, créez un code « Écran cuisine ».',
      'pair.err.incomplete': document.documentElement.classList.contains('kiwi-native') ? 'Écran incomplet. Relancez l’application.' : 'Écran incomplet. Rechargez la page.',
      'pair.err.commit': document.documentElement.classList.contains('kiwi-native') ? 'Appairage impossible. Relancez l’application.' : 'Appairage impossible. Rechargez la page.',
      'pair.err.net': document.documentElement.classList.contains('kiwi-native') ? 'Connexion impossible. Vérifiez le Wi-Fi.' : 'Connexion impossible. Vérifiez le wifi.',
      'link.wait': 'Connexion…',
      'link.up': 'En ligne',
      'link.down': 'Hors ligne',
      'stale.since': 'Hors ligne. Bons tels qu’au dernier contact avec le serveur, à {t}.',
      'stale.snapshot': 'Bons de la dernière synchro, à {t}. Mise à jour en cours…',
      'stale.never': 'Le serveur ne répond pas. Aucun bon reçu pour l’instant.',
      'board.wait': 'Chargement des bons…',
      'board.down': 'Serveur injoignable. Les bons s’afficheront au retour du réseau.',
      'sync.pending': 'Pas encore synchronisé',
      'sync.count': 'Non synchronisé · {n}',
      'sync.ticket': 'bon {n} ({a})',
      'sync.dropped': 'Jamais synchronisé, abandonné après {h} h : {list}. Prévenez la caisse.',
      'notice.ok': 'Compris',
      'kds.off.title': 'Écran cuisine désactivé',
      'kds.off.body': 'L’écran cuisine est désactivé pour cet établissement. Demandez à votre responsable de le réactiver.',
      'tool.sound': 'Son des nouvelles commandes',
      'tool.full': 'Plein écran',
      'tool.theme': 'Jour ou nuit',
      'tool.lang': 'Langue de l’écran',
      'bar.aria': 'Postes de préparation',
      'cols.aria': 'Bons de préparation',
      'bar.all': 'Tous',
      'col.new': 'Nouvelles',
      'col.cook': 'En préparation',
      'col.pass': 'Au passe',
      'empty.new': 'Rien de neuf. Les bons du comptoir arrivent ici.',
      'empty.cook': 'Aucun plat en cours.',
      'empty.pass': 'Le passe est vide.',
      'chip.table': 'Table', 'chip.pager': 'Bipeur',
      'chip.delivery': 'Livraison',
      'chip.takeout': 'À emporter',
      'chip.suite': 'Suite',
      'tk.following': 'À suivre',
      'tk.more': 'En plus',
      'act.take': 'Je prends',
      'act.ready': 'Prête',
      'act.served': 'Remise au serveur',
      'act.stationReady': 'Poste prêt',
      'act.recall': 'Rappeler en cuisine',
      'void.title': 'ANNULATION',
      'void.errServer': 'Annulation non confirmée par le serveur · vérifiez la connexion et réessayez.',
      'void.errSync': 'Annulation non confirmée · réessayez après synchronisation.',
      'void.accept': 'Accepter arrêt',
      'void.reject': 'Déjà prêt',
      'void.rejectNote': '[DÉJÀ PRÊT]',
      'void.client_change': 'Changement client',
      'void.order_error': 'Erreur saisie',
      'void.kitchen_waste': 'Perte cuisine',
      'void.quality_return': 'Retour qualité',
      'void.other': 'Annulation',
    },
    en: {
      'app.name': 'Kitchen',
      'pair.aria': 'Pair the kitchen screen',
      'pair.sub': document.documentElement.classList.contains('kiwi-native')
        ? 'On the till, open Kitchen screen and tap “Link a tablet” (or create the code on the dashboard). Type the six digits here, or scan the QR.'
        : 'On the till, open Kitchen screen and tap “Link a tablet” (or create the code on the dashboard). Type the six digits here, or scan the QR with the camera.',
      'pair.clear': 'Clear',
      'pair.ok': 'Confirm',
      'pair.err.attempts': 'Too many tries. Come back in fifteen minutes.',
      'pair.err.code': 'Invalid or expired code.', 'pair.err.caisse': 'This code opens a till. For this screen, create a “Kitchen screen” code.', 'pair.err.serveur': 'This code opens the waiter app. For this screen, create a “Kitchen screen” code.',
      'pair.err.incomplete': 'Screen incomplete. Reload the page.',
      'pair.err.commit': 'Pairing failed. Reload the page.',
      'pair.err.net': 'No connection. Check the wifi.',
      'link.wait': 'Connecting…',
      'link.up': 'Online',
      'link.down': 'Offline',
      'stale.since': 'Offline. Tickets as of the last contact with the server, at {t}.',
      'stale.snapshot': 'Tickets from the last sync, at {t}. Updating…',
      'stale.never': 'The server is not answering. No tickets received yet.',
      'board.wait': 'Loading tickets…',
      'board.down': 'Server unreachable. Tickets will appear when the network is back.',
      'sync.pending': 'Not synced yet',
      'sync.count': 'Not synced · {n}',
      'sync.ticket': 'ticket {n} ({a})',
      'sync.dropped': 'Never synced, dropped after {h} h: {list}. Tell the counter.',
      'notice.ok': 'Got it',
      'kds.off.title': 'Kitchen display turned off',
      'kds.off.body': 'The kitchen display is turned off for this venue. Ask your manager to turn it back on.',
      'tool.sound': 'Sound for new orders',
      'tool.full': 'Full screen',
      'tool.theme': 'Day or night',
      'tool.lang': 'Screen language',
      'bar.aria': 'Prep stations',
      'cols.aria': 'Kitchen tickets',
      'bar.all': 'All',
      'col.new': 'New',
      'col.cook': 'Cooking',
      'col.pass': 'On the pass',
      'empty.new': 'Nothing new. Counter tickets land here.',
      'empty.cook': 'Nothing cooking.',
      'empty.pass': 'The pass is clear.',
      'chip.table': 'Table', 'chip.pager': 'Pager',
      'chip.delivery': 'Delivery',
      'chip.takeout': 'Takeaway',
      'chip.suite': 'Next course',
      'tk.following': 'To follow',
      'tk.more': 'Extra',
      'act.take': 'I’ve got it',
      'act.ready': 'Ready',
      'act.served': 'Handed over',
      'act.stationReady': 'Station done',
      'act.recall': 'Back to the kitchen',
      'void.title': 'CANCELLED',
      'void.errServer': 'Cancellation not confirmed by the server · check the connection and try again.',
      'void.errSync': 'Cancellation not confirmed · try again after syncing.',
      'void.accept': 'Stop cooking',
      'void.reject': 'Already plated',
      'void.rejectNote': '[ALREADY PLATED]',
      'void.client_change': 'Customer changed',
      'void.order_error': 'Entry error',
      'void.kitchen_waste': 'Kitchen waste',
      'void.quality_return': 'Quality return',
      'void.other': 'Cancelled',
    },
    ar: {
      'app.name': 'المطبخ',
      'pair.aria': 'اربط شاشة المطبخ',
      'pair.sub': 'من الصندوق، افتح «شاشة المطبخ» واضغط «ربط لوحة المطبخ»، أو أنشئ الرمز من لوحة التحكم. ثم اكتب هنا الأرقام الستة أو امسح رمز QR.',
      'pair.clear': 'مسح',
      'pair.ok': 'تأكيد',
      'pair.err.attempts': 'محاولات كثيرة. أعد المحاولة بعد ربع ساعة.',
      'pair.err.code': 'رمز غير صالح أو منتهٍ.', 'pair.err.caisse': 'هذا الرمز خاص بالصندوق. لهذه الشاشة، أنشئ رمز «شاشة المطبخ».', 'pair.err.serveur': 'هذا الرمز خاص بتطبيق النادل. لهذه الشاشة، أنشئ رمز «شاشة المطبخ».',
      'pair.err.incomplete': 'الشاشة غير مكتملة. أعد تحميل الصفحة.',
      'pair.err.commit': 'تعذّر الربط. أعد تحميل الصفحة.',
      'pair.err.net': 'لا يوجد اتصال. تحقّق من الواي فاي.',
      'link.wait': 'جارٍ الاتصال…',
      'link.up': 'متصل',
      'link.down': 'غير متصل',
      'stale.since': 'غير متصل. الطلبات كما كانت عند آخر اتصال بالخادم، الساعة {t}.',
      'stale.snapshot': 'طلبات آخر مزامنة، الساعة {t}. جارٍ التحديث…',
      'stale.never': 'الخادم لا يستجيب. لم تصل أي طلبات بعد.',
      'board.wait': 'جارٍ تحميل الطلبات…',
      'board.down': 'تعذّر الوصول إلى الخادم. ستظهر الطلبات عند عودة الشبكة.',
      'sync.pending': 'لم تتم المزامنة بعد',
      'sync.count': 'لم تتم المزامنة · {n}',
      'sync.ticket': 'الطلب {n} ({a})',
      'sync.dropped': 'لم تتم المزامنة، أُلغي بعد {h} ساعات: {list}. أبلغ الكاشير.',
      'notice.ok': 'حسنًا',
      'kds.off.title': 'شاشة المطبخ متوقفة',
      'kds.off.body': 'شاشة المطبخ متوقفة لهذه المنشأة. اطلب من المسؤول إعادة تشغيلها.',
      'tool.sound': 'صوت الطلبات الجديدة',
      'tool.full': 'ملء الشاشة',
      'tool.theme': 'نهار أو ليل',
      'tool.lang': 'لغة الشاشة',
      'bar.aria': 'مراكز التحضير',
      'cols.aria': 'طلبات المطبخ',
      'bar.all': 'الكل',
      'col.new': 'جديدة',
      'col.cook': 'قيد التحضير',
      'col.pass': 'جاهزة للتقديم',
      'empty.new': 'لا جديد. طلبات الكاشير تصل هنا.',
      'empty.cook': 'لا يوجد طبق قيد التحضير.',
      'empty.pass': 'لا شيء في انتظار التقديم.',
      'chip.table': 'طاولة', 'chip.pager': 'جهاز النداء',
      'chip.delivery': 'توصيل',
      'chip.takeout': 'للأخذ',
      'chip.suite': 'الطبق التالي',
      'tk.following': 'يتبع',
      'tk.more': 'إضافي',
      'act.take': 'أتكفّل به',
      'act.ready': 'جاهز',
      'act.served': 'سُلّم للنادل',
      'act.stationReady': 'المركز جاهز',
      'act.recall': 'إرجاع إلى المطبخ',
      'void.title': 'إلغاء',
      'void.errServer': 'لم يؤكد الخادم الإلغاء · تحقق من الاتصال وأعد المحاولة.',
      'void.errSync': 'لم يتم تأكيد الإلغاء · أعد المحاولة بعد المزامنة.',
      'void.accept': 'أوقف التحضير',
      'void.reject': 'جاهز مسبقًا',
      'void.rejectNote': '[جاهز مسبقًا]',
      'void.client_change': 'تغيير من الزبون',
      'void.order_error': 'خطأ في الإدخال',
      'void.kitchen_waste': 'هدر في المطبخ',
      'void.quality_return': 'إرجاع لعيب',
      'void.other': 'إلغاء',
    },
  };

  /* La langue du passe, dans l'ordre : le choix fait sur CET écran
     (kiwiCuisineLang), puis la langue partagée du produit (kiwiLang, posée par
     le tableau de bord ou l'app), puis celle du navigateur, puis le français.
     Seul le choix explicite est persisté : une langue déduite suit la source
     tant que personne n'a touché au bouton FR/EN/ع. */
  function langOf(v) {
    var l = String(v == null ? '' : v).toLowerCase().split(/[-_]/)[0];
    return LANGS.indexOf(l) >= 0 ? l : null;
  }
  function lang() {
    var l = langOf(ls(LANG_KEY)) || langOf(ls('kiwiLang'));
    if (l) return l;
    try {
      var prefs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
      for (var i = 0; i < prefs.length; i++) { l = langOf(prefs[i]); if (l) return l; }
    } catch (_) {}
    return 'fr';
  }
  /* Une clé absente retombe sur le français, jamais sur la clé nue : mieux
     vaut un mot dans la mauvaise langue qu'un « act.ready » sur le passe. */
  function T(k) {
    var d = DICT[lang()] || DICT.fr;
    return d[k] != null ? d[k] : (DICT.fr[k] != null ? DICT.fr[k] : k);
  }
  function applyLang() {
    var l = lang();
    var html = document.documentElement;
    html.setAttribute('lang', l);
    html.setAttribute('dir', l === 'ar' ? 'rtl' : 'ltr');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = T(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
      String(el.getAttribute('data-i18n-attr')).split(',').forEach(function (pair) {
        var bits = pair.split(':');
        if (bits.length === 2) el.setAttribute(bits[0].trim(), T(bits[1].trim()));
      });
    });
    var lb = $('lang');
    /* « Langue de l’écran : FR » : le nom contient ce que la touche montre,
       pour qui la commande à la voix (WCAG 2.5.3). */
    if (lb) { lb.textContent = LANG_LABEL[l]; lb.setAttribute('aria-label', T('tool.lang') + ' : ' + LANG_LABEL[l]); }
    $('link-txt').textContent = linkText();
    buf = '';
    drawPad();
    paint();
  }

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  /* Les lectures secondaires de cet écran (carte des postes, interrupteur
     KDS) partent avec le même délai réel que la file (assets/kitchen-relay.js) :
     une requête pendue ne doit rien tenir en otage. */
  function fetchTimed(url, init) {
    var ms = (window.KiwiKitchenRelay && KiwiKitchenRelay.timeoutMs) || 8000;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var t = controller ? setTimeout(function () { controller.abort(); }, ms) : null;
    var opts = {};
    Object.keys(init || {}).forEach(function (k) { opts[k] = init[k]; });
    if (controller) opts.signal = controller.signal;
    return fetch(url, opts)
      .then(function (r) { return r.ok ? r.json() : null; })
      .finally(function () { if (t) clearTimeout(t); });
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  var SVG = {
    clock: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m612-292 56-56-148-148v-184h-80v216l172 172ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-400Zm0 320q133 0 226.5-93.5T800-480q0-133-93.5-226.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160Z"/></svg>',
    check: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>',
    hand: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M80-200v-80h800v80H80Zm40-120v-40q0-128 78.5-226T400-710v-10q0-33 23.5-56.5T480-800q33 0 56.5 23.5T560-720v10q124 26 202 124t78 226v40H120Zm82-80h556q-14-104-93-172t-185-68q-106 0-184.5 68T202-400Zm278 0Z"/></svg>',
    empty: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q65 0 123 19t107 53l-58 59q-38-24-81-37.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160q133 0 226.5-93.5T800-480q0-18-2-36t-6-35l65-65q11 32 17 66t6 70q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm-56-216L254-466l56-56 114 114 400-401 56 56-456 457Z"/></svg>',
    on: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M560-131v-82q90-26 145-100t55-168q0-94-55-168T560-749v-82q124 28 202 125.5T840-481q0 127-78 224.5T560-131ZM120-360v-240h160l200-200v640L280-360H120Zm440 40v-322q47 22 73.5 66t26.5 96q0 51-26.5 94.5T560-320ZM400-606l-86 86H200v80h114l86 86v-252ZM300-480Z"/></svg>',
    off: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM480-160q54 0 104-17.5t92-50.5L228-676q-33 42-50.5 92T160-480q0 134 93 227t227 93Zm252-124q33-42 50.5-92T800-480q0-134-93-227t-227-93q-54 0-104 17.5T284-732l448 448ZM480-480Z"/></svg>',
    /* L'annulation portait un ⚠️ — un glyphe rendu par le système, d'une tout
       autre graisse que les six icônes dessinées au-dessus, et différent sur
       chaque tablette. Toutes les icônes de cet écran viennent d'ici. */
    warn: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z"/></svg>',
    sun: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M565-395q35-35 35-85t-35-85q-35-35-85-35t-85 35q-35 35-35 85t35 85q35 35 85 35t85-35Zm-226.5 56.5Q280-397 280-480t58.5-141.5Q397-680 480-680t141.5 58.5Q680-563 680-480t-58.5 141.5Q563-280 480-280t-141.5-58.5ZM200-440H40v-80h160v80Zm720 0H760v-80h160v80ZM440-760v-160h80v160h-80Zm0 720v-160h80v160h-80ZM256-650l-101-97 57-59 96 100-52 56Zm492 496-97-101 53-55 101 97-57 59Zm-98-550 97-101 59 57-100 96-56-52ZM154-212l101-97 55 53-97 101-59-57Zm326-268Z"/></svg>',
    moon: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-120q-150 0-255-105T120-480q0-150 105-255t255-105q14 0 27.5 1t26.5 3q-41 29-65.5 75.5T444-660q0 90 63 153t153 63q55 0 101-24.5t75-65.5q2 13 3 26.5t1 27.5q0 150-105 255T480-120Zm0-80q88 0 158-48.5T740-375q-20 5-40 8t-40 3q-123 0-209.5-86.5T364-660q0-20 3-40t8-40q-78 32-126.5 102T200-480q0 116 82 198t198 82Zm-10-270Z"/></svg>',
    /* Les trois états de synchronisation : Material Symbols tels que vendus
       dans assets/icons/material/ (schedule, wifi_off, warning), tracé intact,
       remplis par currentColor. */
    sync: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m612-292 56-56-148-148v-184h-80v216l172 172ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-400Zm0 320q133 0 226.5-93.5T800-480q0-133-93.5-226.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160Z"/></svg>',
    offline: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M790-56 414-434q-47 11-87.5 33T254-346l-84-86q32-32 69-56t79-42l-90-90q-41 21-76.5 46.5T84-516L0-602q32-32 66.5-57.5T140-708l-84-84 56-56 736 736-58 56Zm-381-93.5Q380-179 380-220q0-42 29-71t71-29q42 0 71 29t29 71q0 41-29 70.5T480-120q-42 0-71-29.5ZM716-358l-29-29-29-29-144-144q81 8 151.5 41T790-432l-74 74Zm160-158q-77-77-178.5-120.5T480-680q-21 0-40.5 1.5T400-674L298-776q44-12 89.5-18t92.5-6q142 0 265 53t215 145l-84 86Z"/></svg>',
    alert: '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z"/></svg>',
  };

  /* ── L'appairage ─────────────────────────────────────────────────────────── */
  var buf = '';
  function paired() { return ls('kiwiPaired') === '1' && !!ls('kiwiLiveMerchant'); }
  function venue() { try { return JSON.parse(ls('kiwiPairedVenue') || 'null'); } catch (_) { return null; } }

  function drawPad() {
    $('pair-dots').innerHTML = [0, 1, 2, 3, 4, 5].map(function (i) {
      return '<span class="dot' + (i < buf.length ? ' on' : '') + '"></span>';
    }).join('');
    if (!$('pair-pad').childNodes.length) {
      $('pair-pad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
        return '<button data-k="' + n + '">' + n + '</button>';
      }).join('') + '<button class="wide" data-k="del">' + T('pair.clear') + '</button>'
        + '<button data-k="0">0</button><button class="wide ok" data-k="ok">' + T('pair.ok') + '</button>';
    }
    /* Confirmer n'a de sens qu'avec six chiffres : avant, un appui trop tôt ne
       faisait rien, sans un mot. */
    var ok = $('pair-pad').querySelector('[data-k="ok"]');
    if (ok) ok.disabled = buf.length !== 6;
  }
  function padFail(msg) {
    $('pair-msg').textContent = msg;
    var p = $('pair');
    p.classList.add('err');
    setTimeout(function () { p.classList.remove('err'); }, 420);
    buf = ''; drawPad();
  }
  function redeem() {
    if (buf.length !== 6) return;
    var code = buf;
    $('pair-msg').textContent = '';
    fetch('/api/pair/redeem', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, want: 'cuisine' }),
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) {
        if (!j || !j.ok || !j.merchant) {
          var e = j && j.error;
          padFail(e === 'too_many_attempts' ? T('pair.err.attempts')
            : e === 'code-for-caisse' || e === 'code-for-serveur' ? T('pair.err.' + e.slice(9)) : T('pair.err.code'));
          return;
        }
        /* Poser l'appairage passe par le geste PARTAGÉ avec la caisse
           (assets/pairing-commit.js). Écrire les quatre clés ici, comme on le
           faisait, laissait cette tablette hériter de tout l'état local du
           commerce précédent : ses ventes, son catalogue, ses établissements,
           son service en cours — mêmes clés, même origine que la caisse, sans
           la purge. Le module manque ⇒ on REFUSE d'appairer, plutôt que de
           lier un nouveau commerçant par-dessus les données de l'ancien. */
        var commit = window.KiwiPairingCommit && window.KiwiPairingCommit.commit;
        if (!commit) { padFail(T('pair.err.incomplete')); return; }
        var res = commit(code, j, {
          /* Nouveau commerce ⇒ l'état local de l'ANCIEN n'a plus de sens : les
             bons « je m'en occupe » désignaient la cuisine d'un autre
             restaurant. La purge partagée emporte déjà COOK_KEY ; la mémoire
             vive de CETTE page, elle, n'appartient qu'à elle. */
          onTenantSwitch: function () {
            S.cooking = {}; S.orders = {}; S.since = 0; S.seen = {};
            /* Les gestes en attente désignaient les bons de l'ANCIEN commerce :
               ils restent rangés sous sa clé, ils ne partent pas chez le
               nouveau. */
            S.pendingBumps = {}; S.bumpsRestored = false;
            resetBoardState();
          },
        });
        if (!res || !res.ok) { padFail(T('pair.err.commit')); return; }
        /* Ré-appairage au MÊME commerce (on rebranche la même cuisine) : rien
           n'a été purgé, mais la file repart d'un état propre comme avant. */
        if (!res.switched) { put(COOK_KEY, '[]'); S.cooking = {}; S.orders = {}; S.since = 0; S.seen = {}; resetBoardState(); }
        start();
      })
      .catch(function () { padFail(T('pair.err.net')); });
  }

  document.addEventListener('click', function (e) {
    var k = e.target.closest('[data-k]');
    if (!k) return;
    var v = k.dataset.k;
    if (v === 'del') buf = buf.slice(0, -1);
    else if (v === 'ok') { redeem(); return; }
    else if (buf.length < 6) buf += v;
    drawPad();
    if (buf.length === 6) setTimeout(redeem, 130);
  });
  document.addEventListener('keydown', function (e) {
    if (!$('pair').classList.contains('on')) return;
    if (/^[0-9]$/.test(e.key) && buf.length < 6) { buf += e.key; drawPad(); if (buf.length === 6) setTimeout(redeem, 130); }
    else if (e.key === 'Backspace') { buf = buf.slice(0, -1); drawPad(); }
    else if (e.key === 'Enter') redeem();
  });

  /* ── Les postes du commerçant ────────────────────────────────────────────
   * Ils viennent de la carte publiée depuis le tableau de bord, dans l'ordre
   * voulu par le patron — c'est l'ordre des onglets. Le bon, lui, porte déjà
   * son poste sur chaque ligne : cette lecture ne sert qu'aux LIBELLÉS et aux
   * couleurs du filtre. Carte injoignable ⇒ pas de barre, et l'écran affiche
   * tout : mieux vaut un filtre absent qu'un filtre qui cache des plats. */
  var PALETTE = ['#1F5D3C', '#3FB67A', '#D99A2B', '#3677A6', '#164A2F', '#C24A2E', '#C97A4A'];
  function loadStations() {
    // Le commerce appairé, comme la file (kitchen-relay.js) · voir ticket #0142.
    var asked = function () { return (window.KiwiKitchenRelay && KiwiKitchenRelay.merchant && KiwiKitchenRelay.merchant()) || ((venue() || {}).merchant) || ''; }, m = asked();
    if (!m) return;
    S.stationsAt = Date.now();
    fetchTimed('/api/menu?merchant=' + encodeURIComponent(m))
      .then(function (j) {
        if (asked() !== m) return;   // la tablette a changé de commerce pendant la question
        /* Injoignable : on garde ce qu'on a, et le sondage retentera. */
        S.stationsOk = !!j;
        if (!j) return;
        var st = (j && j.menu && j.menu.stations) || [];
        /* Les traductions de la carte : le passe affiche le libellé du chef,
           et sa traduction dessous quand l'écran est dans une autre langue. */
        try { if (window.KiwiMenuI18n && j && j.menu) window.KiwiMenuI18n.index(j.menu); } catch (_) {}
        S.stations = st.map(function (s, i) {
          return { id: s.id, name: s.name, color: /^#[0-9a-fA-F]{6}$/.test(s.color || '') ? s.color : PALETTE[i % PALETTE.length] };
        });
        if (j && j.name) { $('store-name').textContent = j.name; }
        if (S.station !== 'all' && !S.stations.some(function (s) { return s.id === S.station; })) S.station = 'all';
        if (S.loaded) saveBoard();
        paint();
      })
      .catch(function () {});
  }

  /* ── Les gestes qui doivent atteindre le serveur ─────────────────────────
     « Prendre », « Prêt » et « Servi » changent l'écran tout de suite, la
     brigade n'attend pas le réseau. Mais un appel perdu l'était pour de bon :
     le sondage ne relit que ce qui a CHANGÉ côté serveur, donc rien ne venait
     corriger l'écran, et la caisse n'apprenait jamais que le plat était prêt.
     Un geste qui échoue reste en file et repart avant chaque sondage.

     ── Abandonné à l'ÂGE, jamais au nombre d'essais ──────────────────────────
     La file abandonnait un geste après 40 essais : à un sondage toutes les
     5 s, « Prête » tapé dans une coupure de quatre minutes disparaissait
     pendant que la carte, elle, restait « prête » à l'écran. Le serveur ne
     l'apprenait jamais, et personne ne le savait. Un geste vit maintenant
     aussi longtemps que son bon : STALE_MS (6 h), la même borne qui retire le
     bon du tableau ici et que la file serveur applique (queue.js). Le bon est
     forcément plus vieux que le geste qui le concerne ; passé STALE_MS, il a
     quitté le passe et le service est fini, rejouer ne servirait plus à
     personne. Un geste abandonné est alors ANNONCÉ à la brigade
     (reportDroppedBumps), avec le numéro du bon : c'est elle qui préviendra
     le comptoir. Tant qu'il attend, la carte porte « Pas encore
     synchronisé ». */
  S.pendingBumps = {};
  /* La file vivait en mémoire seulement : une tablette qui perd le Wi-Fi,
     puis que iOS recycle ou que le cuisinier recharge, oubliait « Prête » et
     le bon revenait « en cuisson » au retour du réseau, sans que la caisse
     ni le serveur aient jamais su que le plat était parti. Elle est donc
     écrite dans le stockage, par commerce appairé, et relue au premier envoi ;
     un geste plus vieux que le service (STALE_MS) n'est pas rejoué. Le serveur
     refuse déjà une transition impossible : rejouer un geste est sans risque. */
  function bumpsKey() {
    var m = (window.KiwiKitchenRelay && KiwiKitchenRelay.merchant && KiwiKitchenRelay.merchant()) || '';
    return m ? 'kiwi:kitchen-bumps-v1:' + m : '';
  }
  function saveBumps() {
    var k = bumpsKey(); if (!k) return;
    try {
      if (Object.keys(S.pendingBumps).length) localStorage.setItem(k, JSON.stringify(S.pendingBumps));
      else localStorage.removeItem(k);
    } catch (_) {}
  }
  function restoreBumps() {
    if (S.bumpsRestored) return;
    var k = bumpsKey(); if (!k) return;
    S.bumpsRestored = true;
    try {
      var saved = JSON.parse(localStorage.getItem(k) || '{}') || {};
      var dropped = false;
      Object.keys(saved).forEach(function (key) {
        var j = saved[key];
        if (!j || !j.id || !j.status || S.pendingBumps[key]) return;
        if ((Date.now() - (Number(j.at) || 0)) < STALE_MS) {
          /* Relu du stockage : par définition, le serveur ne l'a pas accusé. */
          j.failed = true;
          S.pendingBumps[key] = j;
        } else {
          (S.bumpsDropped || (S.bumpsDropped = [])).push(j);
          dropped = true;
        }
      });
      if (dropped) saveBumps();
    } catch (_) {}
  }
  function sendBump(id, status, station) {
    var key = id + '|' + status + '|' + (station || '');
    /* Un même geste ne part qu'une fois à la fois : le tap et le rejeu d'avant
       sondage partageaient sinon deux requêtes pour la même transition. */
    var flights = S.bumpFlights || (S.bumpFlights = {});
    if (flights[key]) return flights[key];
    var job = S.pendingBumps[key] || { id: id, status: status, station: station || '', tries: 0, at: Date.now() };
    /* De quoi nommer le bon s'il faut un jour avouer qu'il n'est jamais parti. */
    var known = S.orders && S.orders[id];
    if (!job.ref && known) job.ref = { number: known.number, channel: known.channel, server: known.server, mode: known.mode };
    job.tries = (Number(job.tries) || 0) + 1;
    S.pendingBumps[key] = job;
    saveBumps();
    var flight = deliver();
    flights[key] = flight;
    flight.then(function () { if (flights[key] === flight) delete flights[key]; });
    return flight;

    function deliver() {
      /* Un rejet (relais natif qui rejette une annulation) compte comme un
         échec réseau : le geste reste en file, le vol se libère. */
      return KiwiKitchenRelay.bump(id, status, station).catch(function () { return null; }).then(function (r) {
        if (r && r.ok !== false) { delete S.pendingBumps[key]; saveBumps(); return true; }
        if (r && r.final) {
          /* Le serveur a RÉPONDU et refuse (transition déjà faite ailleurs, bon
             annulé) : ce geste ne passera jamais. On l'oublie et on relit
             toute la file, pour que l'écran dise ce que le serveur sait. */
          delete S.pendingBumps[key]; saveBumps();
          if (S.pulling) S.refetchAll = true; else S.since = 0;
          return false;
        }
        job.failed = true;
        if (Date.now() - (Number(job.at) || 0) >= STALE_MS) {
          delete S.pendingBumps[key];
          (S.bumpsDropped || (S.bumpsDropped = [])).push(job);
        }
        saveBumps();
        setLive(false);
        return false;
      });
    }
  }
  function flushBumps() {
    restoreBumps();
    var now = Date.now(), dropped = false;
    var jobs = [];
    Object.keys(S.pendingBumps).forEach(function (k) {
      var j = S.pendingBumps[k];
      if (now - (Number(j && j.at) || 0) < STALE_MS) { jobs.push(j); return; }
      delete S.pendingBumps[k];
      (S.bumpsDropped || (S.bumpsDropped = [])).push(j);
      dropped = true;
    });
    if (dropped) saveBumps();
    return Promise.all(jobs.map(function (j) { return sendBump(j.id, j.status, j.station); }));
  }

  /* ── La file ─────────────────────────────────────────────────────────────── */
  /* Un seul relevé à la fois : sur un réseau lent les sondages de 5 s
     s'empilaient et leurs réponses pouvaient s'appliquer dans le désordre.

     ── LE VERROU QUI NE SE RENDAIT JAMAIS ────────────────────────────────────
     Ce verrou se posait, puis attendait les gestes en file et la file elle-
     même, sans aucun délai. Une seule requête pendue (wifi du sous-sol,
     fetch natif sourd à l'annulation) et plus aucun bon n'entrait, pour
     toujours, pendant que la pastille affichait « En ligne ». Désormais :
       · chaque appel du relais est coupé à 8 s (assets/kitchen-relay.js) et
         compte comme un échec, donc la pastille tombe ;
       · le verrou se rend dans TOUS les cas, réussite, échec ou exception ;
       · un relevé qui dépasse PULL_STALL_MS est déclaré mort : sa réponse
         tardive est ignorée (génération), et un nouveau relevé part.
     pull() rend la promesse du relevé qu'il lance (vrai = le serveur a
     répondu), rien si un relevé est déjà en vol (S.pulling) : la boucle s'y
     règle pour espacer ses tours quand rien ne répond. */
  function pull() {
    if (S.pulling && Date.now() - (Number(S.pullAt) || 0) >= PULL_STALL_MS) {
      S.pullGen = (Number(S.pullGen) || 0) + 1;   // sa réponse tardive sera ignorée
      S.pulling = null;
      pullFailed();                       // ce relevé-là ne répondra plus
    }
    if (!window.KiwiKitchenRelay || S.pulling) return;
    /* Un geste refusé pendant un relevé a demandé une relecture complète :
       elle part maintenant, curseur à zéro. */
    if (S.refetchAll) { S.refetchAll = false; S.since = 0; }
    var gen = (Number(S.pullGen) || 0) + 1;
    S.pullGen = gen;
    S.pullAt = Date.now();
    var mine = function () { return S.pullGen === gen; };
    var run = flushBumps().then(function () {
      return KiwiKitchenRelay.pullAll(S.since, 'kitchen');
    }).then(function (j) {
      if (!mine()) return false;
      if (!j || !j.ok) { pullFailed(); return false; }
      /* ── UNE BASE MUETTE N'EST PAS UNE CUISINE VIDE ─────────────────────
       * Quand toutes les lectures de la table `orders` échouent, l'API répond
       * 200 avec une liste vide et `ordersAvailable: false` · elle dit la
       * vérité, mais personne ne l'écoutait. Le passe affichait donc « lien
       * OK » au-dessus d'un écran vide : la panne ressemblait trait pour trait
       * à un creux de service, et c'est le pire moment pour y croire.
       * Pire encore, la liste vide passait ensuite dans le balayage des bons
       * périmés · une panne de base effaçait les plats en cours de cuisson.
       * On sort AVANT d'avoir touché à quoi que ce soit : le tableau garde ce
       * qu'il a, et le bandeau dit que le lien est tombé. */
      if (j.ordersAvailable === false) { pullFailed(); return false; }
      /* Premier tour après un chargement : on RELIT tout ce qui est encore
         ouvert, ce qui est exactement ce qu'on veut — mais ce n'est pas une
         arrivée. Sonner ici ferait carillonner la tablette à chaque
         rechargement, en plein service, pour des bons déjà connus. Une
         relecture complète DEMANDÉE plus tard (un geste refusé) n'est pas un
         rechargement : un bon jamais vu y sonne normalement. */
      var firstPass = !S.loaded;
      /* Seule une réponse à since=0 est la liste complète. Le curseur ne
         bouge pas pendant un relevé (un geste refusé en vol lève
         S.refetchAll au lieu de le toucher) : S.since est donc ici le
         curseur réellement demandé. La relecture demandée partira au tour
         suivant. */
      var fullRead = S.since === 0;
      S.since = S.refetchAll ? 0 : (j.now || S.since);
      S.refetchAll = false;
      S.loaded = true;
      S.fails = 0;
      S.lastOkAt = Date.now();
      S.snapshotAt = 0;                   // le tableau vient du serveur, plus du stockage
      setLive(true);
      /* Une relecture complète est la liste ENTIÈRE des bons ouverts. Ce qui
         n'y figure pas (repris du stockage, rejeté ou réglé pendant la
         coupure) n'est plus au passe. */
      if (fullRead) {
        var present = {};
        (j.orders || []).forEach(function (o) { if (o && o.id) present[o.id] = 1; });
        Object.keys(S.orders).forEach(function (id) {
          if (!present[id]) { delete S.orders[id]; delete S.cooking[id]; }
        });
      }
      /* Un bon annulé (table annulée par le serveur, bon refusé au comptoir) ne
         revient jamais dans `orders` d'un relevé suivant : il n'est que dans
         `cancelledTickets`. Sans cette lecture il restait au passe jusqu'au
         rechargement (audit du 26 nov.). */
      (j.cancelledTickets || []).forEach(function (o) {
        if (o && o.id) { delete S.orders[o.id]; delete S.cooking[o.id]; }
      });
      var fresh = 0;
      /* Le serveur ne renvoie plus les bons du service précédent. Une tablette
         restée ouverte les a toutefois déjà en mémoire : retire-les même
         lorsqu'aucune nouvelle ligne ne revient pour eux. */
      Object.keys(S.orders).forEach(function (id) {
        var old = S.orders[id];
        if (old && old.created_ts && (clockNow() - old.created_ts) > STALE_MS) {
          delete S.orders[id]; delete S.cooking[id];
        }
      });
      var newVoidAlerts = 0;
      (j.orders || []).forEach(function (o) {
        if (!o || !o.id) return;
        if (Array.isArray(o.lines)) o.lines = KiwiKitchenSides.openSides(o.lines);   // un choix servi par un autre poste a sa ligne
        /* Un bon `pending` appartient encore au comptoir : la cuisine ne doit
           pas lancer un plat que le caissier va peut-être refuser. */
        if (o.status === 'pending' || o.status === 'rejected' || o.status === 'archived' || (Array.isArray(o.lines) && !o.lines.length)) {   /* chaque plat annulé : plus rien à préparer */
          delete S.orders[o.id]; delete S.cooking[o.id]; return;
        }
        // A served but unpaid dish can still carry a kitchen cancellation
        // request. Keep its alert actionable until the chef accepts/rejects
        // it; an ordinary served ticket still disappears immediately.
        if (o.status === 'served' && !(o.lines || []).some(function (line) { return line && line.voidAlert; })) {
          delete S.orders[o.id]; delete S.cooking[o.id]; return;
        }
        /* Défense locale complémentaire à la borne de la file serveur. */
        if (o.created_ts && (clockNow() - o.created_ts) > STALE_MS) { delete S.orders[o.id]; return; }
        var had = !!S.seen[o.id];
        if (!had && o.status === 'accepted') { if (!firstPass) fresh++; S.seen[o.id] = 1; }
        /* Un plat ajouté au comptoir à une commande déjà sur l'écran sonne lui aussi. */
        (Array.isArray(o.lines) ? o.lines : []).forEach(function (l) {
          var plus = l && l.more ? o.id + '+' + l.more : '';
          if (!plus || S.seen[plus]) return;
          S.seen[plus] = 1;
          if (had && !firstPass && o.status === 'accepted') fresh++;
        });
        if (Array.isArray(o.lines)) {
          o.lines.forEach(function (l) {
            if (l && l.voidAlert && l.voidAlert.id && !S.seenVoids[l.voidAlert.id]) {
              S.seenVoids[l.voidAlert.id] = 1;
              if (!firstPass) newVoidAlerts++;
            }
          });
        }
        S.orders[o.id] = o;
      });
      /* Un geste tapé ici et pas encore accusé reste vrai à l'écran, même si
         le serveur renvoie le bon dans son état d'avant. */
      applyPendingBumps();
      if (newVoidAlerts) announceVoid();
      else if (fresh) announce(fresh);
      saveCooking();
      saveBoard();
      paint();
      return true;
    }).catch(function () {
      if (mine()) pullFailed();
      return false;
    }).then(function (ok) {
      if (mine()) S.pulling = null;       // le verrou se rend, quoi qu'il arrive
      reportDroppedBumps();
      return ok;
    });
    S.pulling = run;
    return run;
  }

  /* Au-delà, un relevé sans réponse est déclaré mort. Chaque appel du relais
     est déjà coupé à 8 s ; ce filet ne sert que si l'annulation elle-même ne
     passe pas. */
  var PULL_STALL_MS = 45000;

  function pullFailed() {
    S.fails = (Number(S.fails) || 0) + 1;
    setLive(false);
    paint();
  }

  /* Rejoue sur le tableau les gestes encore en file : « Je prends », « Prête »
     et « Remise au serveur » tapés hors ligne ne doivent pas s'effacer parce
     que le serveur, qui ne les connaît pas encore, renvoie l'état d'avant.
     Mêmes règles que les gestes eux-mêmes, plus bas. */
  function applyPendingBumps() {
    var jobs = S.pendingBumps || {};
    Object.keys(jobs).forEach(function (key) {
      var job = jobs[key];
      var o = job && S.orders[job.id];
      if (!o) return;
      if (job.status === 'served') { delete S.orders[job.id]; delete S.cooking[job.id]; return; }
      var lines = (o.lines || []).filter(function (l) { return l && (!job.station || l.station === job.station); });
      if (job.status === 'recall') {
        var whole = o.status === 'ready';
        (o.lines || []).forEach(function (l) {
          if (!l) return;
          if (!job.station || l.station === job.station) { l.stationReady = false; l.stationAccepted = true; }
          else if (whole) l.stationReady = true;
        });
        o.status = 'accepted';
        S.cooking[job.id] = true;
        return;
      }
      if (job.status === 'cooking') lines.forEach(function (l) { l.stationAccepted = true; });
      if (job.status === 'ready') {
        lines.forEach(function (l) { l.stationReady = true; });
        if ((o.lines || []).length && o.lines.every(function (l) { return l && l.stationReady === true; })) {
          o.status = 'ready';
          delete S.cooking[job.id];
        }
      }
    });
  }

  /* Un geste abandonné (STALE_MS) est dit, avec le numéro du bon : la
     brigade est la seule à pouvoir prévenir le comptoir. */
  function reportDroppedBumps() {
    var list = S.bumpsDropped;
    if (!list || !list.length) return;
    S.bumpsDropped = [];
    var act = { cooking: 'act.take', ready: 'act.ready', served: 'act.served', recall: 'act.recall' };
    var refs = list.map(function (j) {
      var o = (j && S.orders[j.id]) || (j && j.ref);
      return T('sync.ticket').replace('{n}', o ? ticketNo(o) : '?').replace('{a}', T(act[j && j.status] || 'act.ready'));
    });
    showNotice(T('sync.dropped').replace('{h}', String(Math.round(STALE_MS / 3600000))).replace('{list}', refs.join(', ')));
  }

  /* ── Le dernier tableau connu ───────────────────────────────────────────
     Une tablette qui redémarre sans réseau s'ouvrait sur trois colonnes
     vides : exactement l'image d'un service calme. On garde donc le dernier
     tableau reçu, par commerce appairé (la clé porte le commerce, rien n'est
     jamais effacé chez un autre), et il revient au démarrage, daté de sa
     dernière synchro. Les postes l'accompagnent : la barre est là dès la
     première image au lieu de pousser les colonnes quand la carte répond, et
     le filtre sert encore après un redémarrage sans réseau. */
  var BOARD_SAVE_MS = 30000;
  function boardKey() {
    var m = (window.KiwiKitchenRelay && KiwiKitchenRelay.merchant && KiwiKitchenRelay.merchant()) || '';
    return m ? 'kiwi:kitchen-board-v1:' + m : '';
  }
  function saveBoard() {
    var k = boardKey(); if (!k) return;
    var body = JSON.stringify(Object.keys(S.orders).map(function (id) { return S.orders[id]; })) + ',"stations":' + JSON.stringify(S.stations || []);
    var now = Date.now();
    /* Écrit quand le tableau change, et au moins toutes les 30 s pour que
       l'heure de synchro annoncée au redémarrage reste juste. */
    if (body === S.boardSaved && now - (Number(S.boardSavedAt) || 0) < BOARD_SAVE_MS) return;
    try {
      localStorage.setItem(k, '{"at":' + (Number(S.lastOkAt) || now) + ',"orders":' + body + '}');
      S.boardSaved = body;
      S.boardSavedAt = now;
    } catch (_) { /* stockage plein : le service continue, seule la reprise à froid y perd */ }
  }
  function loadBoard() {
    var k = boardKey(); if (!k) return false;
    try {
      var snap = JSON.parse(localStorage.getItem(k) || 'null');
      if (!snap || !Array.isArray(snap.orders)) return false;
      if (!(S.stations || []).length && Array.isArray(snap.stations)) S.stations = snap.stations.filter(function (s) { return s && s.id && s.name; });
      var now = clockNow(), n = 0;
      snap.orders.forEach(function (o) {
        if (!o || !o.id || S.orders[o.id]) return;
        if (o.created_ts && now - o.created_ts > STALE_MS) return;
        S.orders[o.id] = o;
        n++;
      });
      if (n) S.snapshotAt = Number(snap.at) || 0;
      return n > 0;
    } catch (_) { return false; }
  }

  function setLive(up) {
    if (S.live === up) return;
    S.live = up;
    var el = $('link');
    el.className = 'link ' + (up ? 'ok' : 'down');
    $('link-txt').textContent = linkText();
    paintStatus();
  }
  /* Depuis quand l'écran est figé se lit dans le bandeau (stale.since). Répétée ici, l'heure
     poussait les boutons du haut hors de l'écran sur une tablette. */
  function linkText() {
    if (S.live === null || S.live === undefined) return T('link.wait');
    return T(S.live ? 'link.up' : 'link.down');
  }
  /* Le bandeau sous les postes, et le compteur des gestes en attente. Ni l'un
     ni l'autre ne porte de bouton : ils peuvent se réécrire sous le doigt. */
  function paintStatus() {
    var el = $('stale');
    if (el) {
      var at = S.lastOkAt || S.snapshotAt;
      var msg = '';
      if (S.live === false) msg = at ? T('stale.since').replace('{t}', hm(at)) : T('stale.never');
      /* La réponse arrive presque toujours dans la demi-seconde : le bandeau ne parle que si elle tarde,
         sinon il poussait tout le tableau à chaque ouverture pour disparaître aussitôt. */
      else if (!S.loaded && S.snapshotAt && Date.now() - (S.openedAt || 0) >= 1200) msg = T('stale.snapshot').replace('{t}', hm(S.snapshotAt));
      el.textContent = msg;
      el.hidden = !msg;
    }
    var sp = $('sync-pending');
    if (sp) {
      var n = unsyncedIds().length;
      sp.textContent = n ? T('sync.count').replace('{n}', String(n)) : '';
      sp.hidden = !n;
    }
  }
  /* Les gestes que le serveur n'a pas accusés après au moins un essai. Un tap
     qui part et réussit dans la seconde ne fait jamais clignoter d'alerte. */
  function unsyncedIds() {
    var jobs = S.pendingBumps || {};
    return Object.keys(jobs).filter(function (k) { return jobs[k] && jobs[k].failed; })
      .map(function (k) { return jobs[k].id; });
  }

  /* Un bon qui arrive ne doit pas pouvoir passer inaperçu : personne ne
     regarde l'écran en permanence, on regarde la plaque. */
  function announce(n) {
    if (S.muted) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      [784, 1046].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        var t0 = ctx.currentTime + i * 0.17;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + 0.38);
      });
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, 1100);
    } catch (_) {}
  }

  /* Une alerte d'annulation doit sonner fort et distinctement pour que le cuisinier arrête immédiatement la cuisson */
  function announceVoid() {
    if (S.muted) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      [880, 660, 440].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = f;
        var t0 = ctx.currentTime + i * 0.2;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + 0.2);
      });
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, 1200);
    } catch (_) {}
  }

  /* ── L'état local « je m'en occupe » ─────────────────────────────────────── */
  function loadCooking() {
    try {
      var a = JSON.parse(ls(COOK_KEY) || '[]');
      if (Array.isArray(a)) a.forEach(function (id) { S.cooking[id] = true; });
    } catch (_) {}
  }
  function saveCooking() {
    // On ne garde que ce qui est encore sur le tableau : sinon la liste
    // grossit tout le service et finit par déborder le stockage.
    var keep = Object.keys(S.cooking).filter(function (id) { return !!S.orders[id]; });
    var next = {};
    keep.forEach(function (id) { next[id] = true; });
    S.cooking = next;
    put(COOK_KEY, JSON.stringify(keep));
  }

  /* ── Rendu ───────────────────────────────────────────────────────────────── */
  function elapsed(o) { var n = clockNow(); return Math.max(0, Math.floor((n - (o.created_ts || n)) / 1000)); }
  function urgency(s) { return s < WARN_S ? 'ok' : s < LATE_S ? 'warn' : 'over'; }
  function mmss(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function hm(ts) { return window.KiwiKitchenRelay && KiwiKitchenRelay.hm ? KiwiKitchenRelay.hm(ts) : new Date(ts || Date.now()).toTimeString().slice(0, 5); } function clockNow() { return window.KiwiKitchenRelay && KiwiKitchenRelay.now ? KiwiKitchenRelay.now() : Date.now(); }

  function matches(o) {
    if (S.station === 'all') return true;
    return (o.lines || []).some(function (l) { return l.station === S.station; });
  }
  function stationIsReady(o) {
    if (S.station === 'all') return o.status === 'ready';
    var lines = (o.lines || []).filter(function (l) { return l.station === S.station; });
    return lines.length > 0 && lines.every(function (l) { return l.stationReady === true; });
  }
  function stationIsAccepted(o) {
    var lines = S.station === 'all'
      ? (o.lines || [])
      : (o.lines || []).filter(function (l) { return l.station === S.station; });
    return lines.length > 0 && lines.every(function (l) { return l.stationAccepted === true; });
  }
  function bucket(o) {
    if (o.status === 'ready' || stationIsReady(o)) return 'pass';
    return stationIsAccepted(o) || S.cooking[o.id] || S.mall ? 'cook' : 'new';   /* centre commercial : payée = en préparation, le minuteur court depuis l'envoi */
  }
  function group(name) {
    return Object.keys(S.orders).map(function (k) { return S.orders[k]; })
      .filter(function (o) { return bucket(o) === name && matches(o); })
      .sort(function (a, b) { return (a.created_ts || 0) - (b.created_ts || 0); });
  }

  /* Le numéro que TOUT LE MONDE peut prononcer. C'est celui du serveur : le
     comptoir l'affiche aussi (kiwi-caisse.html · ticketNo), donc « bon 7 prêt »
     crié depuis le passe désigne bien le bon que le caissier a sous les yeux. */
  function serverInitials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    return ((parts[0][0] || '') + (parts.length > 1 ? (parts[parts.length - 1][0] || '') : '')).toUpperCase();
  }
  function ticketNo(o) {
    var n = String((o && o.number) || 0);
    if (o && o.channel === 'kiwi') {
      var employeePrefix = serverInitials(o.server);
      if (employeePrefix) return employeePrefix + '-' + n;
      return (o.mode === 'takeout' ? 'OPD-' : 'OP-') + n;
    }
    return n;
  }

  function whereChip(o) {
    var pg = Array.isArray(o.lines) && o.lines[0] ? Number(o.lines[0].pager) : 0; if (pg >= 1 && pg <= 20) return '<span class="chip table">' + T('chip.pager') + ' ' + pg + '</span>';   /* restaurant de centre commercial : le bipeur à la place de la table */
    if (o.mode === 'table' && o.table) return '<span class="chip table">' + T('chip.table') + ' ' + esc(o.table) + '</span>';
    if (o.mode === 'delivery') return '<span class="chip away">' + T('chip.delivery') + '</span>';
    return '<span class="chip away">' + T('chip.takeout') + '</span>';
  }

  function card(o, kind) {
    var el = elapsed(o), u = urgency(el);
    /* Traduction d'un libellé de ligne dans la langue de l'écran (vide si
       identique ou inconnue) : le canonique du chef reste en premier. */
    function kdsTr(name) {
      /* `typeof window` : tools/formula-protocol-test.mjs évalue card() hors navigateur. */
      var M = (typeof window !== 'undefined') ? window.KiwiMenuI18n : null; if (!M) return '';
      var src = String(name || '').trim(), tr = M.dish ? M.dish(src, lang()) : M.t(src, lang());   // nom de plat : traduction écrite à la main seulement
      return (tr && tr !== src) ? '<span class="tk-tr">' + esc(tr) + '</span>' : '';
    }
    var items = KiwiKitchenSides.stationLines(o.lines || [], S.station).map(function (l) {
      var off = S.station !== 'all' && l.station !== S.station;
      var note = String(l.note || '').trim();
      var visuals = (Array.isArray(l.visuals) ? l.visuals : []).filter(function (v) {
        return v && (v.name || v.label || v.cn);
      }).map(function (v) {
        return { emoji: v.emoji || v.e || '', name: v.name || v.label || v.cn };
      });
      var visualHtml = visuals.length ? '<span class="tk-visuals">' + visuals.map(function (v) {
        return '<span class="tk-visual">' + (v.emoji ? '<span class="tk-visual-emoji">' + esc(v.emoji) + '</span>' : '') + '<span>' + esc(v.name) + '</span></span>';
      }).join('') + '</span>' : '';
      var formulaTag = l.kind === 'formula-part'
        ? '<span class="tk-formula-tag">' + esc((l.formulaName ? l.formulaName + (l.slotLabel ? ' · ' + l.slotLabel : '') : (l.slotLabel || 'Formule'))) + '</span>'
        : '';
      if (l.more) formulaTag = '<span class="tk-formula-tag">' + T('tk.more') + '</span>' + formulaTag;
      return '<li class="' + (off ? 'off' : '') + '"><span class="tk-q">' + esc(String(Number(l.qty) || 1)) + '×</span>'
        + '<span class="tk-n">' + formulaTag + esc(l.name) + kdsTr(l.name) + visualHtml + (note ? '<span class="tk-note">' + esc(note) + '</span>' : '') + '</span></li>';
    }).join('');
    var act = kind === 'new'
      ? '<button class="tk-act act-accept" data-take="' + esc(o.id) + '">' + SVG.hand + T('act.take') + '</button>'
      : kind === 'cook'
        ? '<button class="tk-act act-ready" data-ready="' + esc(o.id) + '">' + SVG.check + T('act.ready') + '</button>'
        : (o.status === 'ready'
          ? '<button class="tk-act act-served" data-served="' + esc(o.id) + '">' + T('act.served') + '</button>'
          : '<button class="tk-act act-served" disabled>' + T('act.stationReady') + '</button>')
          /* « Prête » tapé trop tôt : le bon revient en préparation au lieu
             d'attendre au passe un plat qui n'est pas fait. */
          + '<button class="tk-recall" data-recall="' + esc(o.id) + '">' + T('act.recall') + '</button>';
    var right = kind === 'pass'
      ? '<span class="tk-timer ok">' + SVG.check + hm(o.updated_ts) + '</span>'
      : '<span class="tk-timer ' + u + '">' + SVG.clock + '<span>' + mmss(el) + '</span></span>';

    var voidBanner = '';
    var voidLine = (o.lines || []).find(function (l) { return l && l.voidAlert; });
    if (voidLine && voidLine.voidAlert) {
      var va = voidLine.voidAlert;
      /* La RAISON est une clé persistée par la caisse : on traduit le
         libellé, jamais le jeton — une raison inconnue reste affichée telle
         quelle plutôt que d'être avalée. */
      var known = ['client_change', 'order_error', 'kitchen_waste', 'quality_return'];
      var reasonLabel = known.indexOf(va.reason) >= 0 ? T('void.' + va.reason)
        : (va.reason || T('void.other'));
      voidBanner = '<div class="tk-void-banner">'
        + '<div class="tk-void-header">' + SVG.warn + '<span>' + T('void.title') + ' : ' + (va.qty || 1) + '× ' + esc(voidLine.name) + ' (' + esc(reasonLabel) + ')</span></div>'
        + '<div class="tk-void-acts">'
        + '<button class="act-void-accept" data-void-ack="' + esc(o.id) + '" data-void-action="accept">' + T('void.accept') + '</button>'
        + '<button class="act-void-reject" data-void-ack="' + esc(o.id) + '" data-void-action="reject">' + T('void.reject') + '</button>'
        + '</div></div>';
    }

    /* La suite d'une table (« Envoyer la suite » en caisse) et, sur le bon
       précédent, ce qui suivra. L'annonce s'éteint dès que la suite de la même
       table arrive : le serveur l'efface aussi, mais un écran déjà chargé ne
       relit pas l'ancien bon. */
    var isSuite = (o.lines || []).some(function (l) { return l && l.course === 'suite'; });
    var followingHtml = '';
    var following = Array.isArray(o.following) ? o.following.filter(function (f) { return f && f.name; }) : [];
    if (typeof courseHas === 'function' && courseHas(o)) followingHtml = CC().html(o, esc);   /* service par plats, même au passe */
    else if (following.length && kind !== 'pass' && o.mode === 'table') {
      var all = (typeof S !== 'undefined' && S.orders) ? S.orders : {};
      var superseded = Object.keys(all).some(function (k) {
        var x = all[k];
        return x && x.id !== o.id && x.mode === 'table' && String(x.table) === String(o.table)
          && (!o.session || !x.session || x.session === o.session)
          && Number(x.created_ts || 0) >= Number(o.created_ts || 0)
          && (x.lines || []).some(function (l) { return l && l.course === 'suite'; });
      });
      if (!superseded) {
        followingHtml = '<div class="tk-following"><strong>' + esc(T('tk.following')) + '</strong>'
          + following.map(function (f) { return esc(String(Number(f.qty) || 1)) + '× ' + esc(f.name); }).join(', ')
          + '</div>';
      }
    }

    /* Un geste fait ici que le serveur n'a pas encore accusé : la carte le
       DIT, au lieu de laisser croire que la caisse le sait déjà. */
    var unsynced = !!S.pendingBumps && Object.keys(S.pendingBumps).some(function (k) {
      var job = S.pendingBumps[k];
      return job && job.id === o.id && job.failed;
    });
    var syncTag = unsynced
      ? '<div class="tk-unsynced" role="status">' + (SVG.sync || '') + '<span>' + esc(T('sync.pending')) + '</span></div>'
      : '';

    return '<article class="tk ' + (kind === 'new' ? 'is-new' : kind === 'pass' ? 'pass' : '')
      + (u === 'over' && kind !== 'pass' ? ' is-late' : '') + '" data-tk="' + esc(o.id) + '">'
      + '<div class="tk-top"><span class="tk-no">' + esc(ticketNo(o)) + '</span>' + right + '</div>'
      + '<div class="tk-meta">' + whereChip(o)
      + (isSuite ? '<span class="chip suite">' + esc((typeof CC === 'function' && CC() && CC().recallChip(o)) || T('chip.suite')) + '</span>' : '')
      + (o.server ? '<span class="chip who">' + esc(o.server) + '</span>' : '') + '</div>'
      + syncTag
      + '<ul class="tk-items">' + items + '</ul>' + followingHtml + voidBanner + act + '</article>';
  }

  /* Service par plats (God mode › Course menu) : assets/cuisine-courses.js. Absent, les bons restent comme avant. */
  var ccApi; function CC() { return ccApi || (ccApi = window.KiwiCuisineCourses ? window.KiwiCuisineCourses({ S: S, lang: lang, paint: function () { paint(); }, notice: function (m) { showNotice(m); }, merchant: function () { return window.KiwiKitchenRelay && KiwiKitchenRelay.merchant ? KiwiKitchenRelay.merchant() : ''; } }) : null); }
  function courseHas(o) { return !!CC() && CC().has(o); }

  function emptyBox(msg, kind) {
    var icon = kind === 'down' ? SVG.offline : kind === 'wait' ? SVG.sync : SVG.empty;
    return '<div class="empty' + (kind ? ' is-' + kind : '') + '">' + icon + '<span>' + esc(msg) + '</span></div>';
  }
  /* Avant la première réponse du serveur, une colonne vide ne prouve rien :
     « Rien de neuf » n'est écrit qu'une fois la file réellement lue. */
  function columnEmpty(key) {
    if (S.loaded) return emptyBox(T(key));
    return S.live === false ? emptyBox(T('board.down'), 'down') : emptyBox(T('board.wait'), 'wait');
  }

  /* ── Le message qui reste ───────────────────────────────────────────────── */
  function showNotice(msg) {
    var el = $('kds-notice');
    if (!el) return;
    S.notices = (S.notices || []).concat(msg).slice(-3);
    el.innerHTML = SVG.alert + '<span>' + esc(S.notices.join(' ')) + '</span>'
      + '<button type="button" data-notice-ok>' + esc(T('notice.ok')) + '</button>';
    el.hidden = false;
  }

  function stationBar() {
    var list = S.stations;
    if (!list.length) return '';
    var count = function (id) {
      return Object.keys(S.orders).filter(function (k) {
        var o = S.orders[k];
        if (o.status === 'ready') return false;   // prête en entier : plus rien à faire, à aucun poste
        if (id === 'all') return true;
        var lines = (o.lines || []).filter(function (l) { return l.station === id; });
        return lines.length > 0 && !lines.every(function (l) { return l.stationReady === true; });
      }).length;
    };
    var btn = function (id, color, label) {
      return '<button class="st' + (S.station === id ? ' on' : '') + '" data-st="' + esc(id) + '">'
        + '<i style="background:' + esc(color) + '"></i><span>' + esc(label) + '</span>'
        + '<span class="ct">' + count(id) + '</span></button>';
    };
    /* Un seul poste ne se filtre pas : « Tous » et « Cuisine » montreraient
       exactement la même chose. On garde la barre pour le compteur. */
    return (list.length > 1 ? btn('all', 'var(--ink)', T('bar.all')) : '')
      + list.map(function (s) { return btn(s.id, s.color, s.name); }).join('');
  }

  /* ── Design 2027 · les couloirs du kit (assets/kit/kds-board.js) ─────
     Le drapeau éteint, rien de ceci ne tourne : le kit n'est pas chargé et
     S.kit reste faux. Allumé, paint() donne aux trois couloirs les bons que
     card() aurait dessinés, dans la forme de <k-lane> ; chaque geste revient
     ici par son nom (takeTicket, readyTicket, recallTicket, serveTicket) et
     l'annulation par le même protocole que le bouton livré. card() n'est pas
     touché : tools/formula-protocol-test.mjs l'évalue hors navigateur. */
  var VOID_REASONS = ['client_change', 'order_error', 'kitchen_waste', 'quality_return'];
  function kt(k, a) { return String(window.KiwiKit.t(k, a)).replace(/[⁦-⁩]/g, ''); }
  function kitFollowing(o, kind) {
    var following = Array.isArray(o.following) ? o.following.filter(function (f) { return f && f.name; }) : [];
    if (!following.length || kind === 'pass' || o.mode !== 'table' || courseHas(o)) return '';
    /* La même règle que card() : la suite arrivée éteint l'annonce. */
    var superseded = Object.keys(S.orders).some(function (k) {
      var x = S.orders[k];
      return x && x.id !== o.id && x.mode === 'table' && String(x.table) === String(o.table)
        && (!o.session || !x.session || x.session === o.session)
        && Number(x.created_ts || 0) >= Number(o.created_ts || 0)
        && (x.lines || []).some(function (l) { return l && l.course === 'suite'; });
    });
    if (superseded) return '';
    return kt('kds.following', { items: following.map(function (f) { return String(Number(f.qty) || 1) + '× ' + f.name; }).join(', ') });
  }
  function kitTicket(o, kind) {
    var M = window.KiwiMenuI18n;
    /* Glovo, Yassir, la livraison maison : le nom et le numéro de la plateforme,
       et son logo (assets/brands/delivery), là où la salle écrit sa table. */
    var dl = o.customer && o.customer.delivery;
    var source = dl && dl.id ? { kind: 'delivery', label: [dl.name || dl.id, dl.brand, dl.ref].filter(Boolean).join(' '), logo: /^(glovo|kooul|yassir)$/.test(dl.id) ? 'assets/brands/delivery/' + dl.id + '.png' : '' }
      : o.mode === 'table' && o.table ? { kind: 'table', label: kt('kds.source.table', { table: String(o.table) }) }
      : o.mode === 'delivery' ? { kind: 'delivery', label: kt('kds.source.delivery') }
        : { kind: 'takeaway', label: kt('kds.source.takeaway') };
    var chips = [], pg = Array.isArray(o.lines) && o.lines[0] ? Number(o.lines[0].pager) : 0; if (pg >= 1 && pg <= 20) chips.push(T('chip.pager') + ' ' + pg);   /* bipeur (centre commercial) */
    if ((o.lines || []).some(function (l) { return l && l.course === 'suite'; })) chips.push((CC() && CC().recallChip(o)) || kt('kds.suite'));
    if (o.server) chips.push(String(o.server));
    var items = KiwiKitchenSides.stationLines(o.lines || [], S.station).map(function (l) {
      var src = String(l.name || '').trim(), tr = '';
      if (M) { try { tr = M.t(src, lang()); } catch (_) { tr = ''; } }
      var mods = (Array.isArray(l.visuals) ? l.visuals : []).filter(function (v) {
        return v && (v.name || v.label || v.cn);
      }).map(function (v) { return String(v.name || v.label || v.cn); });
      return {
        qty: String(Number(l.qty) || 1),
        name: l.name,
        tr: tr && tr !== src ? tr : '',
        tag: l.kind === 'formula-part' ? (l.formulaName ? l.formulaName + (l.slotLabel ? ' · ' + l.slotLabel : '') : (l.slotLabel || 'Formule')) : '',
        plus: l.more && !l.stationReady ? T('tk.more') : '', done: l.stationReady === true,
        mods: mods,
        note: String(l.note || '').trim(),
        off: S.station !== 'all' && l.station !== S.station
      };
    });
    var voidLine = (o.lines || []).find(function (l) { return l && l.voidAlert; });
    var voidAlert = null;
    if (voidLine && voidLine.voidAlert) {
      var va = voidLine.voidAlert;
      var reason = VOID_REASONS.indexOf(va.reason) >= 0 ? kt('kds.void.reason.' + va.reason) : (va.reason || kt('kds.void.reason.other'));
      voidAlert = { text: kt('kds.void.title', { line: (va.qty || 1) + '× ' + voidLine.name, reason: reason }), busy: !!(S.voidAckBusy && S.voidAckBusy[o.id]) };
    }
    var tk = {
      id: o.id, number: ticketNo(o), minutes: Math.floor(elapsed(o) / 60), source: source, chips: chips, items: items,
      following: kitFollowing(o, kind), voidAlert: voidAlert,
      waiting: CC() ? CC().waiting(o) : [],   /* service par plats : {crs, label, items, fire, requested}, tous couloirs ; « Lancer » revient par kitAct */
      unsynced: !!S.pendingBumps && Object.keys(S.pendingBumps).some(function (k) {
        var job = S.pendingBumps[k];
        return job && job.id === o.id && job.failed;
      })
    };
    if (kind === 'pass') { tk.doneAt = hm(o.updated_ts); tk.stationOnly = o.status !== 'ready'; tk.recall = true; }
    return tk;
  }
  function kitPaint(n, c, p) {
    var empty = S.loaded ? '' : (S.live === false ? kt('kds.down') : kt('kds.loading'));
    window.KiwiKdsBoard.paint({
      'new': n.map(function (o) { return kitTicket(o, 'new'); }),
      cook: c.map(function (o) { return kitTicket(o, 'cook'); }),
      pass: p.map(function (o) { return kitTicket(o, 'pass'); }),
      empty: empty
    });
  }
  /* L'annulation reçue en cuisine : le même appel que le bouton livré, son
     échec dit dans le message qui reste (showNotice), jamais avalé. */
  function kitVoidAck(orderId, action) {
    if (!S.voidAckBusy) S.voidAckBusy = {};
    if (S.voidAckBusy[orderId]) return;
    S.voidAckBusy[orderId] = true;
    paint();
    KiwiKitchenRelay.ackVoid(orderId, action).then(function (result) {
      if (!result || !result.ok || !Array.isArray(result.lines)) {
        showNotice(kt('kds.void.not_confirmed'));
        setLive(false);
        return;
      }
      if (S.orders[orderId]) S.orders[orderId].lines = KiwiKitchenSides.openSides(result.lines);
    }).catch(function () {
      showNotice(kt('kds.void.not_confirmed'));
      setLive(false);
    }).finally(function () {
      delete S.voidAckBusy[orderId];
      paint();
    });
  }
  function kitAct(action, id, value) {
    if (action === 'fire') { if (CC()) CC().fire(id, value && value.item); return; }
    if (action === 'start') takeTicket(id);
    else if (action === 'ready') readyTicket(id);
    else if (action === 'recall') recallTicket(id);
    else if (action === 'served') serveTicket(id);
    else if (action === 'void-accept') kitVoidAck(id, 'accept');
    else if (action === 'void-reject') kitVoidAck(id, 'reject');
  }
  function mountKit() {
    if (S.kit) return;
    /* La page pose la taille du mur avant de peindre ; sans le kit, les cartes livrées gardent la leur. */
    if (!window.KiwiKdsBoard || !window.KiwiKit) { document.documentElement.removeAttribute('data-k-surface'); return; }
    S.kit = !!window.KiwiKdsBoard.mount({ stacks: { 'new': $('s-new'), cook: $('s-cook'), pass: $('s-pass') }, act: kitAct });
    if (S.kit) { S.paintSig = ''; paint(); }
  }

  /* Petit écran : la colonne affichée. Un bon pris ou envoyé au passe ne
     quitte plus l'écran sans laisser de trace, le compteur de l'onglet bouge. */
  function showCol(col) {
    $('cols').dataset.col = col;
    var tabs = document.querySelectorAll('#coltabs [data-col]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].dataset.col === col;
      tabs[i].classList.toggle('on', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  /* ── Repeindre seulement ce qui a changé, jamais sous le doigt ────────────
     Le sondage reconstruisait les trois colonnes toutes les 5 s, même quand
     rien n'avait bougé : une carte remplacée entre l'appui et le relâché
     d'un cuisinier avalait son « Prête ». paint() compare maintenant une
     signature de ce qu'il dessine et ne touche pas au DOM si elle est
     identique ; et tant qu'un doigt est posé, la peinture attend son
     relâché (puis le clic qui le suit) avant de passer. Les minuteurs, eux,
     continuent de tourner en place (tickTimers). */
  function boardSig() {
    return JSON.stringify([
      lang(), S.station, S.stations, S.loaded ? 'loaded' : S.live, unsyncedIds().sort(),
      Object.keys(S.cooking).sort(),
      Object.keys(S.orders).sort().map(function (id) { return S.orders[id]; }),
      S.kit ? Object.keys(S.voidAckBusy || {}).sort() : 0,
      S.fireReq || 0,
    ]);
  }
  var POINTER_HOLD_MS = 8000;              // un relâché perdu ne gèle pas l'écran
  function fingerDown() {
    return !!S.pointerDown && Date.now() - (S.pointerDownAt || 0) < POINTER_HOLD_MS;
  }
  function paint() {
    paintStatus();
    if (fingerDown()) { S.paintPending = true; return; }
    var sig = boardSig();
    if (sig === S.paintSig) return;
    S.paintSig = sig;
    S.paintPending = false;
    $('bar').innerHTML = stationBar();
    $('bar').className = 'bar';   // sa place n'est plus tenue, ce qu'elle porte décide
    var n = group('new'), c = group('cook'), p = group('pass');
    /* Un compteur à 0 avant la première réponse serait la même affirmation
       que « Rien de neuf » : il attend lui aussi. */
    var count = function (list) { return (!S.loaded && !list.length) ? '…' : list.length; };
    $('n-new').textContent = count(n);
    $('n-cook').textContent = count(c);
    $('n-pass').textContent = count(p);
    $('t-new').textContent = count(n);
    $('t-cook').textContent = count(c);
    $('t-pass').textContent = count(p);
    if (S.kit) { kitPaint(n, c, p); return; }
    $('s-new').innerHTML = n.length ? n.map(function (o) { return card(o, 'new'); }).join('')
      : columnEmpty('empty.new');
    $('s-cook').innerHTML = c.length ? c.map(function (o) { return card(o, 'cook'); }).join('')
      : columnEmpty('empty.cook');
    $('s-pass').innerHTML = p.length ? p.map(function (o) { return card(o, 'pass'); }).join('')
      : columnEmpty('empty.pass');
  }
  document.addEventListener('pointerdown', function () {
    S.pointerDown = true;
    S.pointerDownAt = Date.now();
  }, true);
  ['pointerup', 'pointercancel'].forEach(function (type) {
    document.addEventListener(type, function () {
      S.pointerDown = false;
      /* Après le clic : il part dans la même tâche que le relâché ou juste
         derrière, et doit trouver le bouton qu'on a touché. */
      if (S.paintPending) setTimeout(function () { if (S.paintPending && !fingerDown()) paint(); }, 50);
    }, true);
  });

  /* Les minuteurs seuls, sans reconstruire le DOM : repeindre une carte sous le
     doigt d'un cuisinier ferait rater le bump d'une seconde sur deux. */
  function tickTimers() {
    if (document.hidden) return;          // personne ne regarde : rien à recalculer
    if (S.kit) window.KiwiKdsBoard.retime(function (id) { var o = S.orders[id]; return o ? Math.floor(elapsed(o) / 60) : 0; });
    document.querySelectorAll('.tk[data-tk]').forEach(function (el) {
      var o = S.orders[el.dataset.tk];
      if (!o || o.status === 'ready') return;
      var t = el.querySelector('.tk-timer');
      if (!t) return;
      var s = elapsed(o), u = urgency(s);
      t.className = 'tk-timer ' + u;
      var v = t.querySelector('span');
      if (v) v.textContent = mmss(s);
      el.classList.toggle('is-late', u === 'over');
    });
    if ($('clock').textContent !== hm()) $('clock').textContent = hm();   // appelée chaque seconde
  }

  /* ── Les gestes du passe ─────────────────────────────────────────────────── */
  /* Un geste qui échoue doit montrer « Pas encore synchronisé » tout de suite,
     pas au prochain sondage ; un geste réussi ne repeint rien (signature). */
  function afterBump() { paint(); }

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-notice-ok]')) {
      var notice = $('kds-notice');
      S.notices = [];
      if (notice) { notice.hidden = true; notice.innerHTML = ''; }
      return;
    }
    var fireBtn = e.target.closest('[data-fire-course]');
    if (fireBtn) { if (!fireBtn.disabled && CC()) CC().fire(fireBtn.dataset.fireId, fireBtn.dataset.fireCourse); return; }
    var voidAck = e.target.closest('[data-void-ack]');
    if (voidAck) {
      var vOrderId = voidAck.dataset.voidAck;
      var vAction = voidAck.dataset.voidAction;
      if (S.voidAckBusy && S.voidAckBusy[vOrderId]) return;
      if (!S.voidAckBusy) S.voidAckBusy = {};
      S.voidAckBusy[vOrderId] = true;
      var error = $('void-error');
      error.hidden = true;
      voidAck.closest('.tk-void-acts').querySelectorAll('button').forEach(function (button) { button.disabled = true; });
      KiwiKitchenRelay.ackVoid(vOrderId, vAction).then(function (result) {
        if (!result || !result.ok || !Array.isArray(result.lines)) {
          error.textContent = T('void.errServer');
          error.hidden = false;
          setLive(false);
          return;
        }
        if (S.orders[vOrderId]) S.orders[vOrderId].lines = KiwiKitchenSides.openSides(result.lines);
        paint();
      }).catch(function () {
        error.textContent = T('void.errSync');
        error.hidden = false;
        setLive(false);
      }).finally(function () {
        delete S.voidAckBusy[vOrderId];
        if (!error.hidden) paint();
      });
      return;
    }

    var st = e.target.closest('[data-st]');
    if (st) { S.station = st.dataset.st; paint(); return; }

    var colTab = e.target.closest('[data-col]');
    if (colTab && colTab.parentNode && colTab.parentNode.id === 'coltabs') { showCol(colTab.dataset.col); return; }

    var take = e.target.closest('[data-take]');
    if (take) { takeTicket(take.dataset.take); return; }
    var rdy = e.target.closest('[data-ready]');
    if (rdy) { readyTicket(rdy.dataset.ready); return; }
    var rcl = e.target.closest('[data-recall]');
    if (rcl) { recallTicket(rcl.dataset.recall); return; }
    var srv = e.target.closest('[data-served]');
    if (srv) { serveTicket(srv.dataset.served); return; }
  });

  /* Les quatre gestes du passe, nommés : le clic du bon livré et les couloirs
     du kit (design 2027) passent par les mêmes. Chacun repeint, donc le
     bon suivant glisse sous le doigt : le second appui d'un double tap ne doit
     pas le prendre aussi (KiwiTapOnce, assets/kit/calm-repaint.js). */
  function tapOnce() { if (window.KiwiTapOnce) window.KiwiTapOnce.arm(); }
  function takeTicket(takeId) {
    var takeOrder = S.orders[takeId];
    if (!takeOrder) return;
    tapOnce();
    var takeStation = S.station === 'all' ? '' : S.station;
    (takeOrder.lines || []).forEach(function (line) {
      if (!takeStation || line.station === takeStation) line.stationAccepted = true;
    });
    delete S.cooking[takeId];
    saveCooking(); paint();
    sendBump(takeId, 'cooking', takeStation).then(afterBump);
  }
  function readyTicket(id) {
    var o = S.orders[id];
    if (!o) return;
    tapOnce();
    /* Optimiste : la brigade ne doit jamais attendre le réseau, elle a les
       mains dans une poêle. Si l'appel échoue, sendBump le garde en file et
       le renvoie avant le prochain sondage. */
    var station = S.station === 'all' ? '' : S.station;
    if (station) {
      (o.lines || []).forEach(function (line) {
        if (line.station === station) line.stationReady = true;
      });
      if ((o.lines || []).length && o.lines.every(function (line) { return line.stationReady === true; })) {
        o.status = 'ready';
        delete S.cooking[id];
      }
    } else {
      (o.lines || []).forEach(function (line) { line.stationReady = true; });
      o.status = 'ready';
      delete S.cooking[id];
    }
    o.updated_ts = clockNow();
    saveCooking(); paint();
    sendBump(id, 'ready', station).then(afterBump);
  }
  function recallTicket(rid) {
    var ro = S.orders[rid];
    if (!ro) return;
    tapOnce();
    var rst = S.station === 'all' ? '' : S.station;
    var readyKey = rid + '|ready|' + rst;
    var flights = S.bumpFlights || {};
    var unsent = S.pendingBumps[readyKey] && !flights[readyKey];
    var wasReady = ro.status === 'ready';
    (ro.lines || []).forEach(function (line) {
      if (!line) return;
      if (!rst || line.station === rst) { line.stationReady = false; line.stationAccepted = true; }
      else if (wasReady) line.stationReady = true;
    });
    ro.status = 'accepted';
    ro.updated_ts = clockNow();
    S.cooking[rid] = true;
    /* Le « Prête » n'est jamais parti (réseau tombé) : le serveur ne l'a pas
       vu, il n'y a rien à rappeler, il suffit de l'oublier. */
    if (unsent) { delete S.pendingBumps[readyKey]; saveBumps(); saveCooking(); paint(); return; }
    saveCooking(); paint();
    /* Il est en vol : le rappel part derrière lui, jamais devant. */
    var after = flights[readyKey] || Promise.resolve();
    after.then(function () { return sendBump(rid, 'recall', rst); }).then(afterBump);
  }
  function serveTicket(sid) {
    /* Le geste est posé AVANT que la carte quitte le tableau : il garde
       ainsi le numéro du bon, à annoncer s'il ne passait jamais. */
    tapOnce();
    var served = sendBump(sid, 'served');
    delete S.orders[sid];
    paint();
    served.then(afterBump);
  }

  /* ── Confort d'un écran mural ────────────────────────────────────────────── */
  /* assets/kds-reminder.js lit ici les bons pas encore pris et l'état du son. */
  window.KiwiKdsState = { untouched: function () { return group('new').map(function (o) { return { id: o.id }; }); }, muted: function () { return !!S.muted; }, lang: lang };
  function paintSound() { $('sound').innerHTML = S.muted ? SVG.off : SVG.on; $('sound').classList.toggle('off', S.muted); }
  /* Le climat suit le système tant que personne n'a tranché ; la première
     pression fige le contraire de ce qui est affiché, et ça reste. Une cuisine
     n'a pas d'écran de réglages : le geste est le réglage. */
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function paintTheme() { $('theme').innerHTML = currentTheme() === 'dark' ? SVG.moon : SVG.sun; }
  function bindTools() {
    S.muted = ls(MUTE_KEY) === '1';
    paintSound();
    paintTheme();
    $('sound').addEventListener('click', function () {
      S.muted = !S.muted; put(MUTE_KEY, S.muted ? '1' : '0'); paintSound();
    });
    $('theme').addEventListener('click', function () {
      put('kiwiTheme', currentTheme() === 'dark' ? 'light' : 'dark');
      if (window.__kiwiApplyTheme) window.__kiwiApplyTheme();
      paintTheme();
    });
    $('lang').addEventListener('click', function () {
      var next = LANGS[(LANGS.indexOf(lang()) + 1) % LANGS.length];
      put(LANG_KEY, next);
      if (document.documentElement.classList.contains('kiwi-native')) put('kiwiNativeLocale', next);
      applyLang();
    });
    $('full').addEventListener('click', function () {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen();
      } catch (_) {}
    });
  }

  /* L'écran ne doit pas s'éteindre au milieu d'un service. Le verrou se perd
     quand l'onglet passe en arrière-plan — on le reprend au retour. */
  var lock = null;
  function keepAwake() {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {});
  }
  /* Écran caché : aucun sondage (la boucle s'arrête d'elle-même). Retour :
     le verrou d'écran, la file ET l'interrupteur KDS tout de suite. */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      idlePolls = 0;
      keepAwake();
      if (!paired()) return;
      S.cfgAt = 0;
      tick();
    } else {
      cancelTick();
    }
  });
  /* Le réseau revient : on n'attend pas la fin de l'espacement. */
  window.addEventListener('online', function () {
    if (!paired() || document.hidden) return;
    S.fails = 0;
    tick();
  });
  /* Le système sait déjà que le wifi est tombé : la pastille aussi. */
  window.addEventListener('offline', function () {
    if (!paired()) return;
    setLive(false);
    paint();
  });

  function checkKdsFeature() {
    S.cfgAt = Date.now();
    try {
      var v = venue();
      var slug = (v && (v.merchant || v.slug || v.venueId)) || '';
      if (!slug) return;
      fetchTimed('/api/config?merchant=' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } })
        .then(function (cfg) {
          if (!cfg || !cfg.features) return;
          var off = cfg.features.kds === false;
          var mall = cfg.features.mallRestaurant === true;
          if (mall !== S.mall) { S.mall = mall; paint(); }
          var ov = $('kds-disabled-overlay');
          if (ov) ov.style.display = off ? 'flex' : 'none';
        }).catch(function () {});
    } catch (_) {}
  }

  /* ── La boucle ───────────────────────────────────────────────────────────
     Un setTimeout qui se réarme, au lieu d'un setInterval aveugle : le délai suit
     ce qui vient de se passer. 5 s quand le serveur répond ; 10, 20 puis 30 s
     d'affilée quand il ne répond plus ; rien quand l'écran est caché. */
  function nextPollDelay(fails) {
    var n = Math.max(0, Math.min(10, Number(fails) || 0));
    return Math.min(POLL_MAX_MS, POLL_MS * Math.pow(2, n));
  }
  var timer = null;
  var idlePolls = 0, pollSignature = null;
  function cancelTick() {
    if (timer) clearTimeout(timer);
    timer = null;
  }
  function scheduleTick(ms) {
    cancelTick();
    if (document.hidden || !paired()) return;
    ms = window.KiwiPoll?.delay(ms) ?? ms;
    timer = setTimeout(tick, ms);
  }
  function tick() {
    cancelTick();
    if (document.hidden || !paired()) return;
    var now = Date.now();
    if (now - (S.cfgAt || 0) >= CONFIG_POLL_MS) checkKdsFeature();
    if (!S.stationsOk && now - (S.stationsAt || 0) >= CONFIG_POLL_MS) loadStations();
    /* Le filet : même si ce relevé ne revenait jamais, la boucle repart et
       pull() le déclarera mort. */
    scheduleTick(PULL_STALL_MS + 1000);
    Promise.resolve(pull() || S.pulling).then(function () {
      var next = boardSig();
      var pending = Object.keys(S.orders).some(function (id) { return /^(pending|accepted|cooking|preparing|ready)$/.test(S.orders[id].status); });
      idlePolls = pending || next !== pollSignature ? 0 : Math.min(5, idlePolls + 1);
      pollSignature = next;
      /* Ligne directe ouverte : la commande s'annonce (functions/api/order/queue.js),
         le relevé n'est qu'un filet d'une minute. Sans elle, trente secondes au
         plus : c'étaient deux minutes, et le premier bon les attendait. */
      var told = window.KiwiLiveSocket && window.KiwiLiveSocket.live();
      scheduleTick(S.fails ? nextPollDelay(S.fails) : Math.min(told ? 60000 : 30000, (told ? 15000 : POLL_MS) * Math.pow(2, idlePolls)));
    });
  }

  /* LA LIGNE DIRECTE (24 déc. 2026). Sans elle, un passe vide espaçait ses
     relevés jusqu'à deux minutes et la première commande attendait d'autant. */
  function heard() { /* le réveil ci-dessous relit ; l'abonnement garde la ligne ouverte */ }
  function joinLive() {
    var line = window.KiwiLiveSocket;
    if (!line) return;
    if (paired()) line.on(ls('kiwiLiveMerchant'), 'cuisine', heard); else line.stop();
  }
  function wakePoll(e) {
    var names = e && e.detail && e.detail.features;   // une vente ou un pointage ne relit pas le passe
    if (names && !/(^|,)(order|service|menu|config|sale-void)/.test(names.join(','))) return;
    idlePolls = 0;
    if (!document.hidden && paired()) tick();
  }
  window.addEventListener('focus', wakePoll);
  document.addEventListener('kiwi:request-wake', wakePoll);
  try {
    if (window.BroadcastChannel) {
      var wakeChannel = new BroadcastChannel('kiwi-live');
      wakeChannel.addEventListener('message', wakePoll);
    }
    window.addEventListener('storage', function (e) { if (e && e.key === 'kiwiSalePing') wakePoll(); });
  } catch (_) {}

  /* ── Démarrage ───────────────────────────────────────────────────────────── */
  function resetBoardState() {
    S.pullGen = (Number(S.pullGen) || 0) + 1;   // un relevé en vol ne s'appliquera pas
    S.pulling = null;
    S.loaded = false; S.lastOkAt = 0; S.snapshotAt = 0; S.fails = 0;
    S.paintSig = ''; S.boardSaved = '';
    S.stations = []; S.station = 'all'; S.stationsOk = false;   // les postes sont ceux d'un commerce
    S.live = null;
    $('link').className = 'link';
    $('link-txt').textContent = linkText();
  }
  function start() {
    joinLive();
    if (!paired()) { cancelTick(); $('pair').classList.add('on'); $('screen').hidden = true; drawPad(); return; }
    $('pair').classList.remove('on');
    $('screen').hidden = false;
    var v = venue();
    if (v && v.name) $('store-name').textContent = v.name;
    loadCooking();
    restoreBumps();
    /* Redémarrage sans réseau : le dernier tableau connu, daté, plutôt que
       trois colonnes vides. Le premier relevé réussi le remplace. */
    if (!S.loaded && !Object.keys(S.orders).length) loadBoard();
    S.openedAt = Date.now(); setTimeout(paintStatus, 1250);
    loadStations();
    paint();
    tickTimers();
    keepAwake();
    S.cfgAt = 0;
    tick();
  }

  function boot() {
    bindTools();
    mountKit();
    applyLang();
    setInterval(tickTimers, 1000);
    start();
    /* Le QR du tableau de bord ouvre kiwi-cuisine?pair=1&code=… : le code est posé
       sur le clavier et attend « Valider ». Un lien reçu ne doit pas appairer
       l'écran tout seul à un autre commerce. */
    var qr = (location.search.match(/[?&]code=(\d{6})(?:&|$)/) || [])[1];
    if (qr && !paired()) { buf = qr; drawPad(); try { history.replaceState(null, '', location.pathname + '?pair=1'); } catch (_) {} try { var okKey = $('pair-pad').querySelector('[data-k="ok"]'); if (okKey) okKey.focus(); } catch (_) {} }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
