    /* « Souvent avec… » (assets/caisse-pairs.js) lit les paires de CE
       commerce ; l'app de démo n'en a pas. */
    window.KiwiPairsMerchant = function () { return svReal() ? svMerchant() : ''; };
    /* Le nom que le serveur donne au commerce (merchant_config.name) l'emporte sur
       tout ce qu'on peut déduire du slug : « Cafe Local Test » est un identifiant
       mis en majuscules, pas l'enseigne du commerçant (« Café Amira »). Il est
       posé par applyEmployeeLive dès que /api/employee a répondu. */
    var svStoreName = '';
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', svApplyIdentity); else svApplyIdentity();

    /* ---------- Helpers ---------- */
    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    /* 68 MAD, 72,50 MAD : les centimes se montrent quand il y en a. Arrondi, le téléphone annonçait 141 MAD pour une addition de 140,50. */
    const madFormat = [0, 2].map(d => new Intl.NumberFormat('fr-FR', { useGrouping: true, minimumFractionDigits: d, maximumFractionDigits: d }));
    const fmtMAD = n => { const v = Math.round((+n || 0) * 100) / 100; return madFormat[Number.isInteger(v) ? 0 : 1].format(v) + ' MAD'; };
    const fmtMADcents = n => n.toFixed(2).replace('.', ',') + ' MAD';
    /* « Encaisser 2 », « 2 · 4 couverts » : un numéro seul ne dit pas que c'est une table. Un nom (T4, Terrasse 3) se lit tel quel. */
    const svTable = id => /^\d+$/.test(String(id)) ? employeePick(`Table ${id}`, `Table ${id}`, `الطاولة ${id}`) : String(id);
    /* Le nom d'une vente dans les livres, celui que la caisse écrit : « Table 2 #11 », « Table 2 #11 · part 1 ». « 11 » tout seul
       restait introuvable par table dans Annuler une vente, Remboursement et Réimprimer. */
    const svSaleLabel = (id, ref, part) => `Table ${id}` + (ref && ref !== 'Commande' ? ` #${ref}` : '') + (part ? ` · part ${part}` : '');

    /* ---------- Employee language ----------
       The preference lives on the device, scoped to the current venue. It is
       deliberately independent from clock-in state so a reload, logout or a
       new shift never sends the employee back to French. */
    const EMPLOYEE_LANGUAGE_KEY = 'kiwi-employee-language:' + (svMerchant() || 'demo');
    /* Le dictionnaire et les motifs vivent dans assets/serveur-lang.js. */
    const EMPLOYEE_TRANSLATIONS = (window.KiwiServeurLang && window.KiwiServeurLang.translations) || { en: {}, ar: {} };
    let employeeLanguage = (() => {
      try {
        // On iOS the app locale wins over old venue defaults. Web remains venue-scoped.
        if (window.Capacitor?.isNativePlatform?.()) {
          const locale = String(localStorage.getItem('kiwiNativeLocale') || navigator.language || 'fr').toLowerCase().split('-')[0];
          return locale === 'en' || locale === 'ar' ? locale : 'fr';
        }
        const saved = localStorage.getItem(EMPLOYEE_LANGUAGE_KEY);
        if (saved === 'ary') return 'ar';
        return ['fr','en','ar'].includes(saved) ? saved : 'fr';
      } catch (_) { return 'fr'; }
    })();
    /* Une ligne de commande garde le libellé du patron (c'est ce que la cuisine
       lit) ; à l'écran du serveur on montre sa traduction. */
    const svLineName = (l) => (window.KiwiMenuI18n && window.KiwiMenuI18n.dish && l) ? window.KiwiMenuI18n.dish(String(l.name || ''), employeeLanguage, l.itemId || l.id) : ((l && l.name) || '');
    const employeeI18nOriginal = new WeakMap();
    const employeeI18nLast = new WeakMap();
    const employeeI18nAttrs = new WeakMap();
    const EMPLOYEE_PATTERNS = (window.KiwiServeurLang && window.KiwiServeurLang.patterns) || [];
    /* Les libellés que lit un lecteur d'écran (aria-label), l'info-bulle (title)
       et l'invite d'un champ (placeholder) se traduisent comme le texte. Un
       rendu qui réécrit l'un d'eux est vu par l'observateur (attributeFilter),
       sinon il restait en français jusqu'au prochain changement de langue. */
    const EMPLOYEE_I18N_ATTRS = ['placeholder', 'aria-label', 'title'];
    const EMPLOYEE_I18N_ATTR_SELECTOR = '[placeholder],[aria-label],[title]';
    /* Global modal dismissal on Escape key and backdrop tap */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const openModal = document.querySelector('.modal-veil.is-open');
        if (openModal) openModal.classList.remove('is-open');
      }
    });
    document.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-veil') && e.target.classList.contains('is-open')) {
        e.target.classList.remove('is-open');
      }
    });

    document.addEventListener('DOMContentLoaded', () => {
      $$('.profil-theme-option').forEach((button) => button.addEventListener('click', () => setThemeChoice(button.dataset.themeChoice)));
      renderThemeChoice();
      $$('.profil-language-option').forEach((button) => button.addEventListener('click', () => setEmployeeLanguage(button.dataset.employeeLanguage)));
      renderEmployeeLanguage();
      if (window.MutationObserver) {
        new MutationObserver((mutations) => mutations.forEach((mutation) => {
          mutation.addedNodes.forEach(translateEmployeeElement);
          if (mutation.type === 'characterData') translateEmployeeTextNode(mutation.target);
          if (mutation.type === 'attributes') translateEmployeeAttrs(mutation.target);
        })).observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: EMPLOYEE_I18N_ATTRS });
      }
    });

    /* ---------- Calendar ---------- */
    const dafrDays = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const monthsEn = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];

    /* ---------- Live clock ---------- */
    let employeeStoreZone = '';
    tickClock();
    setInterval(tickClock, 1000);

    /* ---------- Servers (Yassir + 3 collègues) ---------- */
    let currentUser = 'yassir';
    const servers = {
      yassir: { name: 'Yassir K.', initials: 'YK', status: 'on-duty'  },
      mehdi:  { name: 'Mehdi A.',  initials: 'MA', status: 'on-pause' },
      karim:  { name: 'Karim B.',  initials: 'KB', status: 'on-duty'  },
      sofia:  { name: 'Sofia L.',  initials: 'SL', status: 'on-duty'  },
    };

    /* ---------- Tables (assigned per server) ---------- */
    /* Yassir : T1, T2, T3, T4, T19 — 5 tables (mix de zones + statuts)  */
    /* Mehdi  : T5-T11 (en pause!)  — 7 tables — Yassir peut couvrir     */
    /* Karim  : T12-T16 (terrasse)  — 5 tables                            */
    /* Sofia  : T17, T18, T20, T21 (étage) — 4 tables                    */
    const tables = {
      T1:  { zone: 'salle',    server: 'yassir', covers: 4, status: 'ka-yaklo',     elapsed: 45 },
      T2:  { zone: 'salle',    server: 'yassir', covers: 2, status: 'bgha-ykhlass', elapsed: 12 },
      T3:  { zone: 'salle',    server: 'yassir', covers: 4, status: 'khawya',       elapsed: 0  },
      T4:  { zone: 'salle',    server: 'yassir', covers: 4, status: 'ka-yaklo',     elapsed: 22 },
      T5:  { zone: 'salle',    server: 'mehdi',  covers: 6, status: 'ka-yaklo',     elapsed: 67 },
      T6:  { zone: 'salle',    server: 'mehdi',  covers: 5, status: 'bgha-ykhlass', elapsed: 8  },
      T7:  { zone: 'salle',    server: 'mehdi',  covers: 2, status: 'khlass',       elapsed: 0  },
      T8:  { zone: 'salle',    server: 'mehdi',  covers: 2, status: 'khawya',       elapsed: 0  },
      T9:  { zone: 'salle',    server: 'mehdi',  covers: 2, status: 'ka-yaklo',     elapsed: 14 },
      T10: { zone: 'salle',    server: 'mehdi',  covers: 2, status: 'khawya',       elapsed: 0  },
      T11: { zone: 'salle',    server: 'mehdi',  covers: 3, status: 'ka-yaklo',     elapsed: 31 },
      T12: { zone: 'terrasse', server: 'karim',  covers: 4, status: 'khawya',       elapsed: 0  },
      T13: { zone: 'terrasse', server: 'karim',  covers: 4, status: 'ka-yaklo',     elapsed: 19 },
      T14: { zone: 'terrasse', server: 'karim',  covers: 4, status: 'khawya',       elapsed: 0  },
      T15: { zone: 'terrasse', server: 'karim',  covers: 4, status: 'ka-yaklo',     elapsed: 55 },
      T16: { zone: 'terrasse', server: 'karim',  covers: 6, status: 'ka-yaklo',     elapsed: 38 },
      T17: { zone: 'etage',    server: 'sofia',  covers: 4, status: 'bgha-ykhlass', elapsed: 5  },
      T18: { zone: 'etage',    server: 'sofia',  covers: 4, status: 'khawya',       elapsed: 0  },
      T19: { zone: 'etage',    server: 'yassir', covers: 2, status: 'ka-yaklo',     elapsed: 28 },
      T20: { zone: 'etage',    server: 'sofia',  covers: 4, status: 'khawya',       elapsed: 0  },
      T21: { zone: 'etage',    server: 'sofia',  covers: 4, status: 'khawya',       elapsed: 0  },
    };

    const tableServerIds = (t) => t && Array.isArray(t.servers) && t.servers.length ? t.servers : (t && t.server ? [t.server] : []);
    const isMineTable = (t) => !!t && (!tableServerIds(t).length || tableServerIds(t).includes(currentUser));

    /* Pre-seeded orders for already-occupied tables (read-only mock) */
    const seedOrders = {
      T2: [
        { id: 'm-001', name: 'Salade marocaine', qty: 2, price: 45  },
        { id: 'm-007', name: 'Tajine kefta',     qty: 2, price: 180 },
        { id: 'm-023', name: 'Thé à la menthe',  qty: 1, price: 30  },
        { id: 'm-028', name: "Jus d'avocat",     qty: 1, price: 50  },
      ],
    };

    /* ---------- Menu (same 35 items) ----------
       Même frontière que la caisse : la carte de Café Atlas n'appartient qu'à
       Café Atlas. Un serveur d'un vrai restaurant qui prend une commande sur nos
       tajines fait entrer en cuisine un plat qui n'existe pas. Sa carte à lui
       arrive du tableau de bord, par la même route publique que la caisse. */
    const SV_DEMO = !svReal();
    let catLabels = SV_DEMO ? {
      all:        'Tout',
      entrees:    'Entrées',
      tajines:    'Tajines',
      couscous:   'Couscous',
      pastillas:  'Pastillas',
      sandwiches: 'Sandwiches',
      boissons:   'Boissons',
      desserts:   'Desserts',
    } : { all: 'Tout' };
    let catOrder = SV_DEMO
      ? ['all', 'entrees', 'tajines', 'couscous', 'pastillas', 'sandwiches', 'boissons', 'desserts']
      : ['all'];

    /* ---------- Item options (mirrors dashboard Menu → groupes d'options) ----------
       Same model as the caisse: a group is radio (un seul choix, obligatoire),
       multi (plusieurs choix, certains payants) ou toggle (oui / non).
       A dish that carries one or more groups forces the serveur through the
       options sheet before the line can land in the order. */
    let optionGroups = {
      cuisson:        { name: 'Cuisson',             kind: 'radio',  vals: [{ n: 'Bleu' }, { n: 'Saignant' }, { n: 'À point' }, { n: 'Bien cuit' }] },
      fromage:        { name: 'Suppléments fromage', kind: 'multi',  vals: [{ n: 'Cheddar', p: 8 }, { n: 'Comté', p: 12 }, { n: 'Bleu', p: 10 }, { n: 'Mozzarella', p: 8 }] },
      sauces:         { name: 'Sauces',              kind: 'multi',  vals: [{ n: 'BBQ' }, { n: 'Mayo' }, { n: 'Andalouse' }, { n: 'Algérienne' }, { n: 'Samouraï' }, { n: 'Harissa' }] },
      accompagnement: { name: 'Accompagnement',      kind: 'radio',  vals: [{ n: 'Frites maison' }, { n: 'Salade verte' }, { n: 'Riz safrané' }, { n: 'Légumes vapeur' }] },
      pain:           { name: 'Pain à part',         kind: 'toggle', vals: [{ n: 'Oui' }] },
      coriandre:      { name: 'Sans coriandre',      kind: 'toggle', vals: [{ n: 'Oui' }] },
      piment:         { name: 'Sans piment',         kind: 'toggle', vals: [{ n: 'Oui' }] },
    };
    /* which dishes carry which groups (order = display order in the sheet) */
    let itemOptions = {
      'm-007': ['cuisson', 'coriandre', 'piment'],                  // Tajine kefta (viande hachée + œuf)
      'm-009': ['coriandre', 'pain'],                               // Tajine agneau pruneaux
      'm-003': ['coriandre', 'piment'],                             // Harira
      'm-012': ['coriandre', 'pain'],                               // Couscous royal
      'm-018': ['cuisson', 'sauces', 'fromage', 'accompagnement'],  // Sandwich kefta
      'm-019': ['sauces', 'accompagnement'],                        // Sandwich poulet
      'm-020': ['sauces', 'accompagnement'],                        // Sandwich thon
      'm-021': ['cuisson', 'sauces', 'accompagnement'],             // Bocadillo merguez
      'm-022': ['sauces', 'piment'],                                // Wrap végé
    };
    const itemHasOptions = id => Array.isArray(itemOptions[id]) && itemOptions[id].length > 0;
    /* « Obligatoire » est une propriete du GROUPE, pas de sa forme. La demo
       n'ayant pas ce drapeau, elle retombe sur son ancienne regle (radio =
       obligatoire) ; une vraie carte, elle, peut tres bien porter un choix
       unique facultatif — la taille d'un cafe — qui ne doit rien bloquer. */
    const isReq = def => (def && def.required != null) ? !!def.required : (def && def.kind === 'radio');

    const optsExtra = opts => opts.reduce((s, o) => s + (o.price || 0), 0);
    const optsSig = opts => opts.map(o => o.group + ':' + o.label).sort().join('|');
    /* small inline sliders glyph (no lucide dep, renders immediately) */
    const SLIDERS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';

    let menuItems = SV_DEMO ? [
      {
        id: 'm-fml-brunch',
        cat: 'entrees',
        name: 'Formule Brunch',
        price: 89,
        formula: {
          slots: [
            {
              id: 'sl_pain',
              label: 'Le pain',
              min: 1,
              max: 1,
              choices: [
                { itemId: 'm-018', extra: 0 },
                { itemId: 'm-019', extra: 10 },
              ]
            },
            {
              id: 'sl_boisson',
              label: 'La boisson',
              min: 1,
              max: 1,
              choices: [
                { itemId: 'm-023', extra: 0 },
                { itemId: 'm-024', extra: 0 },
                { itemId: 'm-027', extra: 5 },
              ]
            }
          ]
        }
      },
      { id: 'm-001', cat: 'entrees',    name: 'Salade marocaine',     price: 45  },
      { id: 'm-002', cat: 'entrees',    name: 'Briouates au fromage', price: 60  },
      { id: 'm-003', cat: 'entrees',    name: 'Harira',               price: 35  },
      { id: 'm-004', cat: 'entrees',    name: 'Zaalouk',              price: 40  },
      { id: 'm-005', cat: 'entrees',    name: 'Taktouka',             price: 40  },
      { id: 'm-006', cat: 'entrees',    name: 'Soupe du jour',        price: 35  },
      { id: 'm-007', cat: 'tajines',    name: 'Tajine kefta',         price: 180 },
      { id: 'm-008', cat: 'tajines',    name: 'Tajine poulet citron', price: 150 },
      { id: 'm-009', cat: 'tajines',    name: 'Tajine agneau pruneaux', price: 220 },
      { id: 'm-010', cat: 'tajines',    name: 'Tajine 4 légumes',     price: 120 },
      { id: 'm-011', cat: 'tajines',    name: 'Tajine poisson',       price: 200 },
      { id: 'm-012', cat: 'couscous',   name: 'Couscous royal',       price: 220 },
      { id: 'm-013', cat: 'couscous',   name: 'Couscous tfaya',       price: 180 },
      { id: 'm-014', cat: 'couscous',   name: 'Couscous légumes',     price: 140 },
      { id: 'm-015', cat: 'pastillas',  name: 'Pastilla poulet',      price: 140 },
      { id: 'm-016', cat: 'pastillas',  name: 'Pastilla seafood',     price: 180 },
      { id: 'm-017', cat: 'pastillas',  name: 'Pastilla pigeon',      price: 220 },
      { id: 'm-018', cat: 'sandwiches', name: 'Sandwich kefta',       price: 50  },
      { id: 'm-019', cat: 'sandwiches', name: 'Sandwich poulet',      price: 45  },
      { id: 'm-020', cat: 'sandwiches', name: 'Sandwich thon',        price: 40  },
      { id: 'm-021', cat: 'sandwiches', name: 'Bocadillo merguez',    price: 55  },
      { id: 'm-022', cat: 'sandwiches', name: 'Wrap végé',            price: 42  },
      { id: 'm-023', cat: 'boissons',   name: 'Thé à la menthe',      price: 30  },
      { id: 'm-024', cat: 'boissons',   name: 'Café noir',            price: 15  },
      { id: 'm-025', cat: 'boissons',   name: 'Café au lait',         price: 18  },
      { id: 'm-026', cat: 'boissons',   name: 'Cappuccino',           price: 22  },
      { id: 'm-027', cat: 'boissons',   name: "Jus d'orange",         price: 35  },
      { id: 'm-028', cat: 'boissons',   name: "Jus d'avocat",         price: 50  },
      { id: 'm-029', cat: 'boissons',   name: 'Eau Aïn Saïss',        price: 18  },
      { id: 'm-030', cat: 'boissons',   name: 'Coca-Cola',            price: 25  },
      { id: 'm-031', cat: 'desserts',   name: 'Crème brûlée',         price: 50  },
      { id: 'm-032', cat: 'desserts',   name: 'Cornes de gazelle',    price: 35  },
      { id: 'm-033', cat: 'desserts',   name: 'Pâtisserie maison',    price: 45  },
      { id: 'm-034', cat: 'desserts',   name: 'Fruit de saison',      price: 30  },
      { id: 'm-035', cat: 'desserts',   name: 'Glace artisanale',     price: 40  },
    ] : [];

    /* ── La carte du restaurant, lue depuis le tableau de bord ───────────────
       Même route que la caisse (GET /api/menu?merchant=…, publique, sans
       cookie) et même miroir local rangé par slug, pour qu'une tablette de
       salle hors wifi garde la dernière carte connue. Le serveur ne publie
       jamais : il lit. */
    const SV_CARTE_MIRROR = 'kiwi:menuMirror:v1:';
    /* Les postes de préparation du patron, dans SON ordre — le premier est celui
       qui reçoit un plat qu'il n'a affecté à rien. Vide tant que la carte n'est
       pas arrivée, et vide en démo (où le tri se fait par catégorie). */
    let svStations = [], svCats = [], svFormulaItems = [], activeSub = null;
    /* Les promotions de la carte (assets/menu-promos.js). Même démo que la
       caisse : les desserts, que les autres suites ne facturent jamais. */
    let svPromos = SV_DEMO ? [{ id: 'demo-gouter', name: "L'heure du goûter", kind: 'percent', value: 15,
      all: false, cats: ['desserts'], items: [], from: '', to: '', days: [], start: '', end: '', paused: false, createdAt: 1 }] : [];
    const SV_CARTE_FRESH_MS = 10000;
    const SV_CARTE_TIMEOUT_MS = 10000;
    let svCarteFlight = null, svCarteAt = 0, svCarteSlug = '', svCarteText = '';
    let svCarteState = 'idle';      // idle | loading | ok | empty | error
    /* Availability is an operational switch used during service. Keep the
       employee catalogue in step with the cashier without forcing a reload.
       Deduplicated against the service poll above; svFetchCarte itself stays
       silent while the screen is hidden. */
    if (typeof setInterval === 'function') {
      setInterval(() => { if (!SV_DEMO && svSlug()) svFetchCarte(); }, 15000);
    }

    /* ── Envoyer la commande en cuisine — pour de vrai ────────────────────────
     * « Lancer la commande » n'était qu'un toast. Il effaçait le drapeau « non
     * envoyé » de la table et affichait « commande envoyée · cuisine + bar ».
     * Rien ne partait : pas de requête, pas de ticket, pas de trace. La cuisine
     * n'a jamais rien reçu, la caisse non plus, et le serveur avait la
     * confirmation écrite du contraire. Un onglet rechargé perdait la saisie
     * sans que personne ne puisse le savoir.
     *
     * Le ticket part maintenant vers /api/order/queue (create), la même file que
     * lit le comptoir. Trois règles tiennent le tout :
     *
     * • ON N'ENVOIE QUE LE DELTA. Le serveur relance la même table quand les
     *   convives ajoutent un dessert. Renvoyer toute la commande sortirait les
     *   plats déjà servis une deuxième fois en cuisine. Chaque ligne retient ce
     *   qui est DÉJÀ parti (`sentQty`) et seul l'écart voyage.
     * • ÉCHEC ⇒ LA TABLE RESTE « NON ENVOYÉE ». C'est le fond du problème
     *   qu'on corrige : le serveur doit repartir en sachant que la cuisine n'a
     *   rien reçu, pas avec un accusé de réception inventé.
     * • UNE CLÉ PAR ENVOI, gardée jusqu'au succès. Le wifi d'un café porte mal
     *   jusqu'au fond de la terrasse ; un serveur qui ne voit pas sa
     *   confirmation retape sur « Lancer ». La clé fait rejouer LA commande au
     *   lieu d'en fabriquer une seconde.
     *
     * Une baisse de quantité après l'envoi ne repart pas (l'écart est négatif,
     * donc nul) : le plat est déjà en cuisine, l'annuler est un geste de caisse,
     * pas un renvoi. */
    const svPendingRef = new Map();
    const svPendingBatches = new Map();
    const svSendFlights = new Map();
    /* ── Aucun appel du service sans délai ─────────────────────────────────
     * « Lancer », la demande d'addition, l'encaissement et le sondage
     * partaient sans limite de temps : sur un wifi qui avale les paquets, le
     * bouton restait grisé sans un mot, et le plan de salle se figeait en
     * silence. Chaque appel passe maintenant par ici : un délai réel
     * (AbortController), le corps JSON lu DANS ce délai, et une réponse à
     * plat { ok, status, data }. Un délai dépassé rejette avec `timeout:
     * true` ; une coupure réseau rejette telle quelle. Les deux sont des
     * échecs réseau pour l'appelant, jamais une attente sans fin. */
    const SV_NET_TIMEOUT_MS = 12000;
    /* Un encaissement attend un peu plus qu'une lecture : /api/sale écrit le
       registre et la table dans la même transaction. */
    const SV_PAY_TIMEOUT_MS = 15000;
    const SV_PAY_OFFLINE_MSG = "Pas de réseau. Le paiement n'est pas enregistré, réessayez au retour du réseau.";
    /* ── LE PANIER QUI N'EXISTAIT QUE DANS LA MÉMOIRE DU TÉLÉPHONE ────────
     * Les lignes saisies mais pas encore envoyées ne vivaient nulle part
     * ailleurs que dans `tableOrders`. Un rechargement, un onglet que l'iOS
     * recycle pour récupérer de la RAM, une tablette qui s'éteint : toute la
     * commande en cours disparaissait, et le serveur devait la resaisir de
     * mémoire devant le client. On l'écrit donc à chaque modification, sous
     * une clé qui porte le commerce ET l'opérateur — la tablette est partagée,
     * le brouillon de Yasmine n'est pas celui de Karim.
     *
     * Ne sont écrites que les lignes réellement en attente (`sourceLocal` et
     * `sentQty < qty`) : ce qui vient du serveur sera rendu par la synchro, et
     * réécrire un instantané périmé par-dessus, c'est fabriquer une commande
     * fantôme. C'est exactement le filtre que la fusion canonique applique
     * déjà. */
    const SV_DRAFT_TTL = 12 * 60 * 60 * 1000;
    let svDraftTimer = null;
    /* Dit au serveur ce qui s'est passé, dans ses mots, sans jamais laisser
       croire que c'est parti. */
    const SV_SEND_MSG = {
      'menu-not-published': 'carte non publiée · à publier depuis le tableau de bord',
      'menu-changed':       'refusée par la carte, à corriger',
      'forbidden-merchant': 'tablette non appairée à ce commerce',
      'table-required':     'table introuvable',
      'empty-order':        'rien à envoyer',
      'unsendable-lines':   'lignes non identifiées · commande NON envoyée, retirez-les et resaisissez',
      'not-configured':     'service indisponible · commande NON envoyée',
      'no-merchant':        'aucun commerce appairé · commande NON envoyée',
      'offline':            'hors ligne · commande gardée, elle partira seule au retour du réseau',   // svDrainPendingBatches la renvoie, même référence
      'timeout':            'réponse perdue · commande gardée, elle repartira seule sans doublon',   // délai, 5xx ou connexion coupée : le lot a pu arriver
      'stale-table-visit':  'la table vient de changer (réglée ou réinstallée) · commande gardée, vérifiez-la puis relancez',   // la visite est relue tout de suite : le second « Lancer » part vers la tablée présente
    };
    /* « Lancer » ne reste jamais grisé sans fin : au-delà, la réponse est un
       échec lisible et la commande reste à envoyer. */
    const SV_SEND_TIMEOUT_MS = 12000;
    /* tableOrders is the editable store — populated lazily on first open */
    const tableOrders = {};
    /* Tables with unsent changes (need "Lancer la commande" to send to terminals) */
    const dirtyOrders = new Set(); /* Service par plats (assets/serveur-courses.js, chargé à la demande) : on lui demande par un événement synchrone, sans global partagé. Absent ou éteint, la réponse est undefined et rien ne change. */ const svCourseAsk = (op, d) => { const ev = new CustomEvent('kiwi-serveur-course', { detail: { op, ...d } }); try { document.dispatchEvent(ev); } catch (_) {} return ev.detail.out; };
    const serviceDraftTimers = new Map();
    /* Stable per-line id so the same dish can sit on two lines with
       different kitchen notes (id stays = menu id for menu / routing lookups). */
    let lineSeq = Date.now() * 100 + Math.floor(Math.random() * 100);   // jamais 0 : deux téléphones, ou un rechargement, redonnaient ln1 à deux plats
    const newLineUid = () => 'ln' + (++lineSeq);
    /* Escape user-typed text before it goes into innerHTML. */
    /* A refusal reads as a sentence, never as the API's code
       (« Modification refusée : floor-table-required »). */
    const SV_ERR = {
      'floor-table-required': 'cette table n\u2019est pas dans votre coupure',
      'stale-table-visit': 'la table a été réglée ou rouverte, rechargez-la',
      'concurrent-update': 'un collègue vient de la modifier, réessayez',
      'table-operation-conflict': 'un collègue vient de la modifier, réessayez',
      'session-closed': 'la table est déjà fermée',
      'service-closed': 'le service est fermé',
      'order-not-found': 'commande introuvable, elle a peut-être été réglée',
      'not-found': 'commande introuvable, elle a peut-être été réglée',
      'line-not-on-order': 'ce plat n\u2019est plus sur la commande',
      'bad-transition': 'la commande a déjà changé d\u2019état',
      'too-many-lines': 'trop de lignes sur une seule commande',
      'empty-order': 'la commande est vide',
      'write-failed': 'le serveur n\u2019a pas pu enregistrer, réessayez',
    };
    /* Background refreshes wait for the waiter's hand. A poll or the minute
       tick rebuilt the menu or the table sheet mid-tap: the button under the
       finger vanished before its click, and a kitchen note lost focus and closed the keyboard. A rebuild waits until
       no finger is down, no field it would replace is focused (a note holds the table sheet, never the floor) and the last touch is 900 ms old. */
    let svTouching = false, svLastTouch = 0;
    ['pointerdown', 'pointerup', 'pointercancel'].forEach((type) => {
      document.addEventListener(type, () => { svTouching = type === 'pointerdown'; svLastTouch = Date.now(); }, true);
    });
    const svDeferred = {};
    const svErrLabel = code => SV_ERR[String(code || '')] || 'opération impossible, réessayez';
    const esc = s => String(s == null ? '' : s)
      .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    /* Ce que le serveur sait déjà encaissé sur la visite ouverte de la table
       sans avoir soldé de commande (parts d'une addition partagée, acomptes
       d'une table fusionnée ici). L'addition proposée en est diminuée : une
       table fusionnée après un paiement partiel proposait de nouveau le total
       réuni, et l'acompte était encaissé deux fois. */
    const serviceVisitCredit = new Map();   // tableId → centimes
    /* ---------- State ---------- */
    let currentTab = 'tables';
    let activeTableId = null;       // currently viewing in screen-table
    let menuContextId = null;       // table for which menu is collecting items
    let activeFilter = 'all';
    let activeCat = 'all';
    let currentScope = 'mine';      // 'mine' | 'all'
    let shiftStart = null;
    let tablesPaid = 0;
    let attendanceAction = 'clock-in';
    let attendanceCode = '';

    /* ---------- Browse mode: read-only ----------
       « Consulter sans pointer » ouvre le planning et les heures, rien d'autre.
       Un employé non pointé ne prend ni commande ni paiement : le serveur
       refuse déjà (activeServiceEmployee exige un pointage ouvert), et le
       client ne le laisse même plus essayer. Trois verrous, du plus large au
       plus fin : `inert` sur tout ce qui n'est pas le profil, un garde-clic
       unique en phase de capture, et un garde au pied de chaque fonction qui
       écrit (commande, paiement, état de table, ouverture, onglet). */
    const SV_BROWSE_MSG = 'Pointez votre arrivée pour prendre une commande ou un paiement';
    const SV_BROWSE_OPEN_MODALS = ['month-schedule-modal', 'hours-history-modal'];
    document.addEventListener('click', (e) => {
      if (!svBrowseMode() || !e.target || !e.target.closest) return;
      const zone = e.target.closest('#screen-table, #menu-cart-bar, #screen-main .tab:not(.tab-profil), .modal-veil');
      if (!zone || SV_BROWSE_OPEN_MODALS.includes(zone.id)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      svBrowseGuard();
    }, true);

    /* ---------- PIN login ---------- */
    let pinInput = '';

    let liveEmployeeState = null;
    let pinBusy = false;

    $('#pin-keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      handlePinKey(btn.dataset.key);
    });

    // Physical keyboard support (desktop demo)
    document.addEventListener('keydown', (e) => {
      if (!SV_DEMO) return;
      if (!$('#screen-pin').classList.contains('is-active')) return;
      if (e.key >= '0' && e.key <= '9') { handlePinKey(e.key); return; }
      if (e.key === 'Backspace')         { handlePinKey('back'); return; }
    });

    const employeeLogin = $('#employee-login');
    if (!SV_DEMO) document.body.classList.add('live-employee-portal');
    if (employeeLogin) employeeLogin.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (SV_DEMO || pinBusy) return;
      const email = String($('#employee-email').value || '').trim();
      const pin = String($('#employee-pin').value || '').replace(/\D/g, '').slice(0, 4);
      const error = $('#employee-login-error');
      const button = $('#employee-login-submit');
      error.textContent = '';
      if (!/^\S+@\S+\.\S+$/.test(email) || !/^\d{4}$/.test(pin)) {
        error.textContent = 'Entrez votre email et votre code à 4 chiffres.';
        return;
      }
      pinBusy = true; button.disabled = true;
      try {
        if (!window.KiwiEmployeeLive) throw new Error('not-configured');
        openEmployeeSession(await window.KiwiEmployeeLive.login(email, pin));
        $('#employee-pin').value = '';
      } catch (err) {
        const c = err && err.code;
        error.textContent = c === 'too_many_attempts' ? 'Trop d’essais. Réessayez dans quelques minutes.'
          : c === 'store-suspended' ? 'Cet établissement est suspendu.'
          : c === 'employee-access-ambiguous' ? 'Cet email existe dans plusieurs établissements. Contactez votre responsable.'
          : (c === 'not-configured' || c === 'rate-limit-unavailable' || (err && err.status >= 500)) ? 'Service momentanément indisponible. Réessayez.'
          : (err && !err.status && !c) ? 'Connexion indisponible. Vérifiez le réseau et réessayez.'
          : 'Email ou code personnel incorrect.';
      } finally {
        pinBusy = false; button.disabled = false;
      }
    });

    /* ===========================================================
       ROLES — identity model
       -----------------------------------------------------------
       Same terminal, multiple roles. PIN 0000 logs in a non-server
       employee (plongeur in the demo) — same UI, same clock-in,
       same welcome flash, but a restricted main view (profil only).
       Any other 4-digit code logs in the serveur with full access.
       =========================================================== */
    const ROLES = {
      serveur: {
        id: 'yassir',  name: 'Yassir', fullName: 'Yassir K.',  initials: 'YK',
        role: 'Serveur',  tabs: ['tables', 'menu', 'notifications', 'profil'],
        defaultTab: 'tables', restricted: false,
      },
      plongeur: {
        id: 'mounir',  name: 'Mounir', fullName: 'Mounir A.',  initials: 'MA',
        role: 'Plongeur', tabs: ['notifications', 'profil'],
        defaultTab: 'profil', restricted: true,
      },
    };
    let activeRole = ROLES.serveur;

    /* ── Real / paired store → neutralize ALL demo staff + floor state ──────────
       Mirrors the caisse's applyStoreIdentity: a real store's waiter app opens
       with an empty floor and generic staff, never the Café Atlas demo roster
       (Yassir / Mehdi / Karim / Sofia) or pre-seeded tables/orders. Local demo
       (unpaired localhost) is untouched — svReal() is false there. */
    if (svReal()) {
      // Floor: BLANK it — not Café Atlas's specific T1-T21 layout (that geometry —
      // Yassir's salle, Karim's terrasse, Sofia's étage — is demo data, and showing
      // one venue's floor inside another is the P7 leak). Delete every seeded table
      // so the waiter opens an empty floor until the store builds its own; every
      // renderer here iterates Object.keys(tables) or guards tables[id], so empty is
      // safe. currentUser still resolves in `servers` (kept, renamed generic below).
      Object.keys(tables).forEach(function (id) { svSetTable(id, null); });
      // No pre-seeded orders on a clean floor.
      Object.keys(seedOrders).forEach(function (id) { delete seedOrders[id]; });
      // Roster: generic, all on-duty (drops the "en pause" colleague alert too).
      var _svGen = { yassir: 'Serveur', mehdi: 'Serveur 2', karim: 'Serveur 3', sofia: 'Serveur 4' };
      Object.keys(servers).forEach(function (k) {
        servers[k].name = _svGen[k] || 'Serveur';
        servers[k].initials = 'S';
        servers[k].status = 'on-duty';
      });
      // Role identity: generic when no operator-managed PIN personalizes it. A
      // managed PIN still wins via resolveRole()'s Object.assign.
      ROLES.serveur.id = 'serveur'; ROLES.serveur.name = 'Serveur';
      ROLES.serveur.fullName = 'Serveur'; ROLES.serveur.initials = 'S';
      ROLES.plongeur.name = 'Plongeur'; ROLES.plongeur.fullName = 'Plongeur';
      ROLES.plongeur.initials = 'P';
      // The id is also the SCHEDULE_DATA key, and 'mounir' is a demo week
      // (08:00–16:00, Mounir A.). The serveur was moved off it above; the
      // restricted role kept it, so a real store's employee opened their profile
      // on a schedule that belongs to Café Atlas. Now that EVERY non-floor role
      // lands here — cook, cashier, magasinier — it must be blank too:
      // renderSchedule() no-ops on an unknown id, renderHours() already does.
      ROLES.plongeur.id = 'plongeur';
    }

    /* A clocked-in floor employee receives the store floor for the explicit
       "Toutes les tables" coverage view. The edge still identifies which
       tables are theirs and which belong to a paused colleague, so alerts are
       targeted instead of ringing every phone for every ticket. */
    let serviceSyncTimer = null;
    let serviceOrderSince = 0;
    let serviceEventSince = 0;
    let servicePlanTick = 0;
    const serviceOrderStatus = new Map();
    /* Canonical kitchen/order rows keyed by order id. Shared table snapshots
       are transport/cache only; once this map has answered, they may never add
       a sent item that does not exist in /api/order/queue. */
    const serviceCanonicalOrders = new Map();
    const serviceTableSessions = new Map();
    const serviceReopenedBills = new Map();
    let serviceReopenedBillsAvailable = !!SV_DEMO;
    const serviceTableSessionRevisions = new Map();
    let serviceCanonicalReady = false;
    const serviceEventSeen = new Set();
    const serviceStateVersion = new Map();
    const serviceBillAwaiting = new Map();
    const SERVICE_BILL_SYNC_VERSION = 4;
    const teamMessageSeen = new Set();
    const serviceMineTables = new Set();
    const servicePausedTables = new Set();
    const serviceNotifications = [];
    serveurPaymentSupport();   // la fidélité restée en attente repart au chargement (payment-support.js, que des fonctions depuis l'étape 9)
    let serviceUnread = 0;
    let serviceHistoryKey = '', serviceHistoryDurable = true;

    let serviceTableLocks = {};

    /* ── Ce que l'app sait, et depuis quand ──────────────────────────────────
     * Les erreurs de synchro étaient avalées (`.catch(() => {})`) : sans
     * réseau, le plan de salle restait figé, tables « libres » comprises, et
     * rien ne le disait. svSync retient la dernière synchro RÉUSSIE ; les
     * données sont « en retard » quand le dernier tour a échoué, quand le
     * système se sait hors ligne, ou quand aucune synchro n'a réussi depuis
     * trois tours. Alors, et seulement alors, l'en-tête l'écrit avec l'heure. */
    const SV_POLL_TIMEOUT_MS = 10000;
    const SV_POLL_SKIP = {};
    const svSync = { lastOkAt: 0, failing: false, resumedAt: 0 };

    window.addEventListener('online', () => { svRenderSyncStatus(); if (shiftStart && !SV_DEMO) { try { pollServiceSync(); } catch (_) {} } });
    window.addEventListener('offline', () => {
      svRenderSyncStatus();
      if (currentTab === 'tables') svWhenIdle('tables', () => { try { renderTables(); } catch (_) {} });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      svSync.resumedAt = Date.now();
      svRenderSyncStatus();
      if (shiftStart && !SV_DEMO && liveEmployeeState) { try { pollServiceSync(); } catch (_) {} }
    });
    if (typeof setInterval === 'function') {
      setInterval(() => { if (!document.hidden) svRenderSyncStatus(); }, 10000);
    }

    /* Matériel Symbols (assets/icons/material/schedule.svg, wifi_off.svg),
       tracés intacts, remplis par currentColor. */
    const SV_ICON_SYNC = '<svg class="ms" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m612-292 56-56-148-148v-184h-80v216l172 172ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-400Zm0 320q133 0 226.5-93.5T800-480q0-133-93.5-226.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160Z"/></svg>';
    const SV_ICON_OFFLINE = '<svg class="ms" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M790-56 414-434q-47 11-87.5 33T254-346l-84-86q32-32 69-56t79-42l-90-90q-41 21-76.5 46.5T84-516L0-602q32-32 66.5-57.5T140-708l-84-84 56-56 736 736-58 56Zm-381-93.5Q380-179 380-220q0-42 29-71t71-29q42 0 71 29t29 71q0 41-29 70.5T480-120q-42 0-71-29.5ZM716-358l-29-29-29-29-144-144q81 8 151.5 41T790-432l-74 74Zm160-158q-77-77-178.5-120.5T480-680q-21 0-40.5 1.5T400-674L298-776q44-12 89.5-18t92.5-6q142 0 265 53t215 145l-84 86Z"/></svg>';

    /* ── Le plan de salle avant sa première synchro ──────────────────────────
       Le plan (les tables) arrive avec la session ; leur ÉTAT (occupée,
       addition, libre) n'arrive qu'avec la première synchro. Avant, toutes les
       tables s'affichaient « libres », ce qui est faux pendant le service :
       une ligne le dit au-dessus du plan, et un plan vide distingue
       « chargement », « injoignable » et « réellement vide ». */

    /* Six secondes restent la cadence de référence : c'est elle qui tient
       partout tant que le concentrateur temps réel n'est pas déployé, et c'est
       elle qui revient d'elle-même à la moindre coupure de socket. Quand une
       socket EST ouverte, la caisse réveille le serveur à l'instant où une
       table change — le sondage n'est plus la façon d'apprendre le changement,
       seulement le filet, et il peut s'espacer. On relit la cadence à chaque
       tour : il n'y a rien à défaire au retour. */
    const SERVICE_SYNC_FAST = 6000;
    const SERVICE_SYNC_LIVE = 20000;
    /* L'abonnement se retente à chaque tour, et c'est voulu : live-socket.js
       est chargé en `defer` (donc après ce script) et le commerçant n'est connu
       qu'une fois l'employé pointé. Un appel de plus quand la salle est déjà la
       bonne ne coûte rien — KiwiLiveSocket.on ressort aussitôt. */

    /* ── LE LOT PARTI À MOITIÉ ────────────────────────────────────────────
     * Un lot enregistré ici est une commande que le serveur a validée devant
     * le client mais dont la cuisine n'a pas encore accusé réception. Il était
     * bien écrit sur le disque — et plus jamais relu tout seul : il fallait
     * que quelqu'un rouvre CETTE table et appuie de nouveau sur envoyer. Une
     * tablette qui se recharge au mauvais moment laissait donc une commande en
     * suspens que personne ne savait en suspens.
     *
     * On les vide au démarrage, au retour du réseau et après chaque synchro réussie. `svSendOrder`
     * repart du lot stocké avec sa référence d'origine : c'est la même
     * commande, pas une seconde. */
    let svDrainAt = 0, svDrainTimer = 0; // fenêtre de 4 s, et le vidage reporté à sa fin

    window.addEventListener('online', () => { try { svDrainPendingBatches(); } catch (_) {} });
    /* Le dernier instant où l'on peut encore écrire : l'onglet que l'iOS
       recycle ne repasse pas par un événement plus tardif. */
    window.addEventListener('pagehide', () => { try { svSaveDrafts(); } catch (_) {} });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { try { svSaveDrafts(); } catch (_) {} }
    });

    /* A service login is an identity boundary, not just a different name in
       the header. Table drafts live in memory so they survive navigation inside
       one shift, but they must NEVER survive logout / clock-out and become the
       next employee's bill. In particular, cancel every delayed state upload
       before clearing the lines: otherwise a 300 ms timer created by employee A
       fires after employee B logs in and republishes A's bill with B's session. */

    /* ===========================================================
       Six-digit caisse code — gates "Pointer l'arrivée"
       -----------------------------------------------------------
       The employee's login proves who they are. The short-lived code
       shown by the paired caisse proves they are inside the store.
       =========================================================== */
    let nfcTapped = false;

    $('#attendance-code').addEventListener('input', (event) => {
      const value = String(event.target.value || '').replace(/\D/g, '').slice(0, 6);
      event.target.value = value;
      attendanceCode = value;
      if (value.length === 6) fireNfcTap();
      else resetNfc();
    });

    /* ---------- Clock-in / Clock-out ---------- */
    $('#ci-button').addEventListener('click', async () => {
      const btn = $('#ci-button');
      if (btn.classList.contains('is-loading')) return;
      btn.classList.add('is-loading');
      try {
        if (window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      } catch (_) {}

      let cloudStart = null;
      if (!SV_DEMO) {
        try {
          if (attendanceAction === 'clock-out') {
            await finishClockOut();
            btn.classList.remove('is-loading');
            return;
          }
          const saved = await window.KiwiEmployeeLive.clockIn(attendanceCode);
          if (saved && saved.queued) toast(PUNCH_SAVED, 3200);
          cloudStart = saved && saved.entry && saved.entry.inTs ? new Date(saved.entry.inTs) : new Date();
          if (liveEmployeeState && liveEmployeeState.attendance) liveEmployeeState.attendance.open = saved.entry || null;
          consumeAttendanceCode();
        } catch (err) {
          btn.classList.remove('is-loading');
          if (pinError(err && err.code, err && err.status)) endRevokedSession();
          return;
        }
      }
      enterServiceAfterClockIn(btn, cloudStart);
    });

    /* The shift is open: the same entry whether the code came from the field
       above or from the kit's pad (kiwiSkin2027:team). */

    /* ===========================================================
       BROWSE MODE — consult schedule from home without clocking in
       -----------------------------------------------------------
       Employee taps "Consulter sans pointer" on the clock-in screen.
       We jump straight to a read-only profil view:
         · no shiftStart (no live duration ticking)
         · body.is-browse-mode hides shift-card, gamification, tabs
         · off-shift banner shows a "Pointer mon arrivée" CTA that
           returns to the normal clock-in flow if they're actually
           at the restaurant.
       =========================================================== */

    // Entry point on clock-in screen
    $('#ci-browse-link').addEventListener('click', () => {
      enterBrowseMode();
    });

    // "Pointer mon arrivée" CTA inside the off-shift banner — bounce back
    // to the clock-in screen so the employee can enter the caisse code.
    $('#offshift-clockin').addEventListener('click', () => {
      exitBrowseMode();
      prepareAttendanceGate('clock-in');
      lucide.createIcons();
    });

    // "Se déconnecter" — full logout back to PIN screen.
    $('#offshift-logout').addEventListener('click', () => {
      exitBrowseMode();
      logoutEmployeeSession();
    });

    /* ---------- Greeting flash sequence (post clock-in) ---------- */

    /* The lock names nobody until someone has signed in on this phone: on a
       fresh install it greeted "Yassir", a stranger to whoever holds it. Once
       an employee has used the device we greet them, with a way to hand over. */

    document.querySelector('[data-pin-switch]')?.addEventListener('click', function () {
      const who = document.querySelector('[data-pin-who]');
      if (who) { delete who.dataset.employee; who.textContent = who.dataset.venue || 'Kiwi'; }
      this.hidden = true;
      pinInput = ''; renderPinDots();
    });

    /* Pointage gardé sur le téléphone (réseau coupé) : l'employé le sait, puis
       apprend qu'il est parti, ou qu'il a été refusé (assets/employee-live.js). */
    const PUNCH_SAVED = 'Pointage enregistré sur ce téléphone · envoi dès le retour du réseau';
    document.addEventListener('kiwi-employee-punch-queue', (event) => {
      const d = (event && event.detail) || {};
      if (d.rejected && d.rejected.some((r) => r && (r.error === 'attendance-full' || r.error === 'too-many-punches'))) toast(employeePick('Pointage refusé · voyez avec votre responsable', 'Clock entry refused · check with your manager', 'تم رفض التسجيل · راجع مسؤولك'), 4200);
      else if (d.rejected && d.rejected.length) toast('Pointage du téléphone refusé · voyez avec votre responsable', 4200);
      else if (d.sent && !d.pending) toast('Pointage du téléphone envoyé', 2400);
    });

    /* ---------- Design 2027 (kiwiSkin2027:team) ----------
       The sign-in and the attendance code on the kit's pad
       (assets/kit/team-pin.js), judged by KiwiPinFlow's team and clock rows.
       Live sessions only: the demo keeps its own keypad. What the pad does not
       decide stays here: loading the session, and what follows a recorded
       clock-in or clock-out. Flag off, KiwiTeamPin never exists. */

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountTeamSignIn);
    else mountTeamSignIn();

    $('#profil-clockout').addEventListener('click', () => {
      clockOut();
    });

    /* ---------- Tabs ---------- */
    /* Slide + rubber-band the highlight pill to the active tab (Instagram-style). */
    let btPillLeft = null, btPillW = null;

    window.addEventListener('resize', () => moveBtPill(true));

    $$('.bt-btn').forEach(btn => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
    });

    /* ---------- Tables tab ---------- */
    const statusLabel = {
      'khawya':       'Libre',
      'a-commander':  'À commander',
      'ka-yaklo':     'En cours',
      'bgha-ykhlass': 'Addition demandée',
      'ka-tkhdam':    'Paiement…',
      'khlass':       'Réglée',
    };

    $('#scope-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-scope]');
      if (!btn) return;
      currentScope = btn.dataset.scope;
      renderTables();
    });

    $('#table-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      activeFilter = btn.dataset.filter;
      renderTables();
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-reset-filter]')) {
        activeFilter = 'all';
        renderTables();
      }
    });

    // Colleague-pause alert → switch to "Toutes" view
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-go-all]')) {
        currentScope = 'all';
        renderTables();
      }
    });

    document.addEventListener('click', (e) => {
      const card = e.target.closest('.table-card');
      if (card && currentTab === 'tables') {
        openTableDetail(card.dataset.table);
      }
    });

    /* ---------- Table Detail Screen ---------- */

    /* Special table detail view when a split is in progress */

    /* Leave the table-detail screen and land cleanly on the FLOOR.
       Bug fix: the back arrow / "Lancer" used to call showScreen('screen-main')
       WITHOUT setTab('tables'). showScreen only toggles the full-screen layer —
       not the inner tab panel — so after the take-order → menu flow (where
       currentTab is 'menu') you were dropped onto the Menu panel still showing
       "Commande pour Tx", with no back affordance. The screen felt frozen.
       Always return to the Tables floor and clear the lingering order context. */

    /* ---- back button ---- */
    $('#td-back').addEventListener('click', returnToFloor);

    /* ---- footer actions ---- */
    $('#td-footer').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (activeTableId && (!serviceReopenedBillsAvailable || serviceReopenedBills.has(activeTableId))) {
        toast(`Table ${activeTableId} · note rouverte, règlement au comptoir`, 4800);
        return;
      }

      if (action === 'take-order') {
        const t = tables[activeTableId];
        if (t && t.status === 'a-commander') {
          svSetTable(activeTableId, { status: 'ka-yaklo', elapsed: 0 });
          publishServiceTableState(activeTableId, t.status, t.covers, false);
        }
        menuContextId = activeTableId;
        showScreen('screen-main');
        setTab('menu');
      } else if (action === 'lancer') {
        // Fire the order to the kitchen + bar terminals, then return to the
        // floor — the server's work at this table is done for now. (Previously
        // we stayed on the detail screen and the back arrow misrouted to the
        // Menu panel, which read as a freeze.)
        const sentId = activeTableId;
        const order = tableOrders[sentId] || [];
        const hasNotes = order.some(l => (l.note || '').trim());
        let msg = `Table ${sentId} · commande envoyée`;
        const dests = svStationNames(order);
        if (dests)                            msg += ` · ${dests}`;
        if (hasNotes)                         msg += ` · notes transmises`;

        /* La vitrine n'a pas de commerce derrière : rien à envoyer, et le
           parcours de démonstration doit rester instantané. */
        if (SV_DEMO) {
          order.forEach((l) => { l.sentQty = l.qty; }); svLinesSent(sentId);   // partie, pour la vitrine : « Encaisser » la refusait sinon
          returnToFloor();
          toast(msg);
          return;
        }

        /* Le bouton se verrouille le temps de l'aller-retour — sans cela un
           serveur pressé tape deux fois et part avant la réponse. Il DIT
           aussi qu'il travaille : un bouton simplement grisé, sur un wifi
           lent, se lisait comme une app plantée. L'envoi a un délai
           (SV_SEND_TIMEOUT_MS) ; au-delà, l'échec est annoncé et la commande
           reste à envoyer. */
        btn.disabled = true;
        btn.classList.add('is-busy');
        btn.setAttribute('aria-busy', 'true');
        btn.innerHTML = `<span class="td-btn-spinner" aria-hidden="true"></span> ${esc(employeeTranslation('Envoi en cours…'))}`;
        svSendOrder(sentId).then((res) => {
          /* Rien n'est parti : on ne dit PAS « commande envoyée ». Le drapeau
           * « non envoyée » reste, le serveur reste sur la table. Annoncer la
           * cuisine ici était le faux succès que svSendOrderBatch vient de
           * cesser de produire — la moitié appelante doit cesser de l'annoncer
           * aussi, sinon le correctif ne se voit nulle part. */
          if (res.ok && res.nothing) {
            btn.disabled = false;
            if (!res.awaiting) svLinesSent(sentId);   // tout est déjà en cuisine : le drapeau « non envoyée » tombe, sinon « Lancer » restait affiché pour rien
            renderTableDetail();
            toast(`Table ${sentId} · rien de nouveau à envoyer`, 3600);
            return;
          }
          if (res.ok) {
            publishServiceTableState(sentId, tables[sentId].status, tables[sentId].covers, false);
            svLinesSent(sentId);
            returnToFloor();
            const base = res.awaitingTill ? employeeTranslation('Envoyée à la caisse · en attente de validation') : msg, sentMsg = res.reference ? `${base} · ticket ${res.reference}` : base;
            /* Envoi partiel : ce qui est parti est parti, mais le serveur doit
             * savoir que des lignes sont restées à quai. */
            toast(res.dropped > 0
              ? `${sentMsg} · ${res.dropped} ligne(s) non identifiée(s) NON envoyée(s)`
              : sentMsg, res.dropped > 0 ? 5200 : undefined);
          } else {
            /* On NE nettoie pas le drapeau : la table doit rester marquée « non
               envoyée », c'est tout l'objet de ce changement. Le serveur reste
               sur la table, voit pourquoi, et peut relancer. */
            btn.disabled = false;
            renderTableDetail();
            if (res.error === 'stale-table-visit') try { pollServiceSync(); } catch (_) {}   // sans attendre les six secondes : la visite présente est connue avant le second « Lancer »
            toast(`Table ${sentId} · ${SV_SEND_MSG[res.error] || 'envoi impossible'}${res.names && res.names.length ? ' : ' + [...new Set(res.names)].join(', ') : ''}`, res.names && res.names.length ? 6000 : 4200);
          }
        });
      } else if (action === 'ask-bill') {
        const t = tables[activeTableId];
        const id = activeTableId;
        /* Sans réseau, la demande ne peut pas partir : on le dit tout de suite,
           sans basculer la table, plutôt que d'attendre un délai. */
        if (!SV_DEMO && svKnownOffline()) {
          toast("Pas de réseau. L'addition n'est pas transmise, réessayez au retour du réseau.", 5200);
          return;
        }
        const previousStatus = t.status;
        svSetTable(id, { status: 'bgha-ykhlass', elapsed: 0 });
        renderTableDetail();
        btn.disabled = true;
        const result = await publishServiceTableState(id, t.status, t.covers, false);
        btn.disabled = false;
        if (!result.ok) {
          svSetTable(id, { status: previousStatus });
          renderTableDetail();
          toast(result.error === 'offline'
            ? "Pas de réseau. L'addition n'est pas transmise, réessayez au retour du réseau."
            : `Table ${id} · addition non transmise, réessayez`, 5200);
          return;
        }
        toast(`Addition demandée pour ${id}`);
      } else if (action === 'pay') {
        if (!(liveEmployeeState?.store?.serverPayments !== false)) {
          toast(employeePick(`Table ${activeTableId} · l'encaissement se fait à la caisse`, `Table ${activeTableId} · payment is taken at the till`, `الطاولة ${activeTableId} · الدفع يتم في الصندوق`), 4800);
          return;
        }
        const pending = (tableOrders[activeTableId] || []).some((line) =>
          Math.max(0, Number(line.qty) || 0) > Math.max(0, Number(line.sentQty) || 0) && !svCourseAsk('held', { tableId: activeTableId, l: line, all: tableOrders[activeTableId] }));
        if (pending || dirtyOrders.has(activeTableId)) {
          toast(employeePick(`Table ${activeTableId} · envoyez d'abord la commande en cuisine`, `Table ${activeTableId} · send the order to the kitchen first`, `الطاولة ${activeTableId} · أرسل الطلب إلى المطبخ أولاً`), 4800);
          return;
        }
        if (svCourseAsk('fire-all', { tableId: activeTableId, action: 'pay' })) return; openPayChoice(activeTableId);   /* encaisser lance d'abord ce qui attend */
      } else if (action === 'print-bill') {
        /* Le téléphone n'a pas d'imprimante : il demande à la caisse hub
           d'impression de sortir l'addition de cette table. Ce bouton
           affichait « Impression… » sans rien envoyer nulle part. */
        const id = activeTableId;
        if (SV_DEMO) { toast(employeePick(`Table ${id} · addition envoyée à la caisse`, `Table ${id} · bill sent to the till`, `الطاولة ${id} · أُرسل الحساب إلى الصندوق`)); return; }
        const unsent = (tableOrders[id] || []).some((line) =>
          Math.max(0, Number(line.qty) || 0) > Math.max(0, Number(line.sentQty) || 0) && !svCourseAsk('held', { tableId: id, l: line, all: tableOrders[id] }));
        if (!unsent && !dirtyOrders.has(id) && svCourseAsk('fire-all', { tableId: id, action: 'print-bill' })) return; if (unsent || dirtyOrders.has(id)) {
          toast(employeePick(`Table ${id} · envoyez d'abord la commande en cuisine`, `Table ${id} · send the order to the kitchen first`, `الطاولة ${id} · أرسل الطلب إلى المطبخ أولاً`), 4800);
          return;
        }
        if (svKnownOffline()) { toast(employeePick("Pas de réseau. L'addition n'est pas imprimée, réessayez.", 'No network. The bill was not printed, try again.', 'لا توجد شبكة. لم يُطبع الحساب، أعد المحاولة.'), 5200); return; }
        btn.disabled = true;
        let sent = null;
        try {
          sent = await svFetchJson('/api/service/events', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ merchant: svSlug(), printBill: { table: id } }),
          });
        } catch (_) { sent = null; }
        btn.disabled = false;
        toast(sent && sent.ok && sent.data && sent.data.ok
          ? employeePick(`Table ${id} · addition envoyée à l'imprimante de la caisse`, `Table ${id} · bill sent to the till's printer`, `الطاولة ${id} · أُرسل الحساب إلى طابعة الصندوق`)
          : employeePick(`Table ${id} · impression non transmise, réessayez`, `Table ${id} · print not sent, try again`, `الطاولة ${id} · لم تُرسل الطباعة، أعد المحاولة`), 4200);
      } else if (action === 'cancel-table') {
        const id = activeTableId;
        const expectedSession = serviceTableSessions.get(id) || '';
        if (!SV_DEMO && !expectedSession) {
          toast(`Table ${id} · visite non synchronisée, réessayez`, 5200);
          return;
        }
        if (!confirm(employeePick(
          `Annuler toute la table ${id} ? Les commandes envoyées seront retirées et la cuisine prévenue. Aucun paiement ne sera enregistré.`,
          `Cancel the whole table ${id}? Orders already sent will be withdrawn and the kitchen told. No payment will be recorded.`,
          `إلغاء الطاولة ${id} بالكامل؟ ستُسحب الطلبات المرسلة ويُبلَّغ المطبخ. لن يُسجَّل أي دفع.`))) return;
        btn.disabled = true;
        let result;
        if (!SV_DEMO) {
          try {
            const data = await postServiceCancellation({ merchant: svSlug(),
              cancelTable: { table: id, expectedSession } });
            try { result = await publishServiceTableState(id, 'khawya', 0, false); }
            catch (_) { result = { ok: true }; /* canonical visit was already closed */ }
            result.cancelled = Number(data.ordersCancelled) || 0;
            result.sessionClosed = true;
          } catch (error) {
            btn.disabled = false;
            toast(`Table ${id} conservée · ${error.message || 'annulation impossible'}`, 5200);
            return;
          }
        } else result = { ok: true, cancelled: 0, sessionClosed: true };
        btn.disabled = false;
        svSetTable(id, { status: 'khawya', covers: 0, elapsed: 0, orderNo: undefined });
        svDropTableVisit(id);
        returnToFloor();
        if (!result.ok) toast(`Table ${id} annulée · cuisine prévenue · plan en cours de synchronisation`, 5200);
        else toast(`Table ${id} annulée · ${result.cancelled} commande${result.cancelled > 1 ? 's' : ''} retirée${result.cancelled > 1 ? 's' : ''} · cuisine prévenue`);
      } else if (action === 'resume-split') {
        // Reopen the split modal directly on the flow screen
        openSplitModal(activeTableId);
      } else if (action === 'cancel-split') {
        const id = activeTableId;
        const sp = tableSplits.get(id);
        const paidCount = sp ? sp.paidCount : 0;
        const confirmMsg = paidCount > 0
          ? employeePick(
              `Annuler le partage ? ${paidCount} part${paidCount > 1 ? 's' : ''} déjà réglée${paidCount > 1 ? 's' : ''} ne ${paidCount > 1 ? 'seront' : 'sera'} pas remboursée${paidCount > 1 ? 's' : ''}.`,
              `Cancel the split? ${paidCount} share${paidCount > 1 ? 's' : ''} already paid will not be refunded.`,
              `إلغاء التقسيم؟ ${paidCount > 1 ? paidCount + ' حصص مدفوعة لن تُسترد' : 'حصة واحدة مدفوعة لن تُسترد'}.`)
          : employeePick('Annuler le partage en cours ?', 'Cancel the split in progress?', 'إلغاء التقسيم الجاري؟');
        if (!confirm(confirmMsg)) return;
        svForgetSplit(id);   // la mémoire et le stockage : sinon le partage revient au sondage suivant
        // Restore table to bgha-ykhlass so the cashier can encaisser normally
        svSetTable(id, { status: 'bgha-ykhlass' });
        renderTableDetail();
        if (currentTab === 'tables') renderTables();
        toast('Partage annulé');
      } else if (action === 'transfer-table') {
        openTransferTableModal(activeTableId);
      } else if (action === 'merge-table') {
        openMergeTableModal(activeTableId);
      }
    });

    /* ── LA COMMANDE EN ATTENTE DE CETTE TABLE ────────────────────────────
     * `serviceCanonicalOrders` porte déjà tout ce qui vit sur le plancher,
     * statut compris. On ne garde que ce qui attend vraiment une décision. */

    /* ── ACCEPTER DEPUIS LA SALLE ─────────────────────────────────────────
     * Le serveur engage la cuisine et signe de son nom : `server` voyage avec
     * la transition, exactement comme quand le comptoir accepte. En cas
     * d'échec, la commande RESTE en attente et le bouton revient — jamais de
     * confirmation écrite d'un envoi qui n'a pas eu lieu. */
    $('#td-body').addEventListener('click', (e) => {
      const accBtn = e.target.closest('[data-accept-order]');
      if (!accBtn || accBtn.disabled) return;
      const orderId = accBtn.dataset.acceptOrder;
      const slug = svMerchant();
      if (!orderId || !slug) { toast('Commande introuvable'); return; }
      accBtn.disabled = true;
      accBtn.textContent = 'Envoi…';
      svFetchJson('/api/order/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          merchant: slug,
          id: orderId,
          status: 'accepted',
          server: (activeRole && (activeRole.fullName || activeRole.name)) || '',
        }),
      })
        .then((r) => ({ ok: r.ok, j: r.data }))
        .then(({ ok, j }) => {
          if (!ok || !j || j.ok !== true) throw new Error((j && j.error) || 'refus');
          const cached = serviceCanonicalOrders.get(orderId);
          if (cached) cached.status = 'accepted';
          serviceOrderStatus.set(orderId, 'accepted');
          toast('Commande envoyée en cuisine');
          renderTableDetail();
        })
        .catch((err) => {
          accBtn.disabled = false;
          accBtn.textContent = 'Accepter · envoyer en cuisine';
          toast(String(err && err.message) === 'floor-table-required'
            ? 'Cette table n\u2019est pas dans votre coupure'
            : 'Envoi impossible · la commande reste en attente');
        });
    });

    /* ---- qty buttons in table detail ---- */
    $('#td-body').addEventListener('click', (e) => {
      const qBtn = e.target.closest('[data-qty]');
      if (!qBtn) return;
      const row = qBtn.closest('[data-order-uid]');
      if (!row) return;
      changeOrderQty(activeTableId, row.dataset.orderUid, qBtn.dataset.qty === 'inc' ? 1 : -1);
    });

    /* ---- per-dish kitchen note — persist as the serveur types (no re-render,
       so focus stays); the note then routes with that dish to its station ---- */
    $('#td-body').addEventListener('input', (e) => {
      const inp = e.target.closest('.td-item-note');
      if (!inp || !activeTableId) return;
      const line = (tableOrders[activeTableId] || []).find(l => l.uid === inp.dataset.noteUid);
      if (line) {
        line.note = inp.value;
        inp.classList.toggle('has-note', !!inp.value.trim());
        markDirty(activeTableId);
      }
    });

    $('#td-body').addEventListener('change', async (e) => {
      const inp = e.target.closest('.td-item-note');
      if (!inp || !activeTableId) return;
      const line = (tableOrders[activeTableId] || []).find(l => l.uid === inp.dataset.noteUid);
      if (line && line.sentQty > 0 && !SV_DEMO) {
        try {
          const res = await svFetchJson('/api/order/queue', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              merchant: svSlug(),
              editLine: {
                table: activeTableId,
                lineId: line.canonicalUid || line.uid || line.id, ...(line.orderId ? { orderId: line.orderId } : {}),
                note: inp.value,
                actor: activeRole.fullName || activeRole.name || 'Serveur'
              }
            })
          });
          const data = res.data;
          if (!res.ok || (data && !data.ok)) {
            if (data && data.reason === 'accepted') {
              toast('Plat déjà en cuisine · parlez au chef ou annulez');
            } else {
              toast(`Note : ${(data && data.error) || 'erreur de modification'}`);
            }
          }
        } catch (_) {}
      }
    });

    let voidLineTarget = null;

    let selectedVoidReason = 'client_change';
    let selectedVoidIsWaste = 0;

    /* Le parent facturé et les composants gratuits sont atomiques. Le lien
       formulaUid évite de toucher une boisson identique ajoutée hors formule. */

    $('#void-reasons-chips') && $('#void-reasons-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.void-reason-chip');
      if (!chip) return;
      selectedVoidReason = chip.dataset.voidReason;
      selectedVoidIsWaste = Number(chip.dataset.isWaste) || 0;
      document.querySelectorAll('#void-reasons-chips .void-reason-chip').forEach(c => c.classList.remove('is-active'));
      chip.classList.add('is-active');
    });

    document.getElementById('void-reason-modal').addEventListener('click', (e) => {
      if (e.target.closest('#void-confirm')) { confirmVoidLine(); return; }
      if (e.target.closest('#void-cancel') || e.target === $('#void-reason-modal')) {
        if ($('#void-confirm')?.disabled) { toast('Annulation en cours · attendez la réponse du serveur'); return; }
        $('#void-reason-modal').classList.remove('is-open');
        voidLineTarget = null;
        return;
      }
    });

    /* ---------- New Table modal ---------- */
    let newTableId = null;
    let newTableCovers = 2;

    $('#new-table-modal').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-nt-covers]');
      if (chip) { newTableCovers = parseInt(chip.dataset.ntCovers); renderNewTableChips(); return; }
      if (e.target.closest('#nt-confirm')) { confirmNewTable(); return; }
      if (e.target.closest('#nt-cancel') || e.target === $('#new-table-modal'))
        { $('#new-table-modal').classList.remove('is-open'); return; }
    });

    /* ---------- Transfer Table modal ---------- */
    let trfFromId = null;
    let trfSelectedToId = null;

    $('#transfer-table-modal').addEventListener('click', (e) => {
      const card = e.target.closest('[data-trf-to]');
      if (card) {
        trfSelectedToId = card.dataset.trfTo;
        renderTransferTableGrid();
        const btnText = $('#trf-btn-text');
        if (btnText) btnText.textContent = `Déplacer vers ${trfSelectedToId}`;
        const confirmBtn = $('#trf-confirm');
        if (confirmBtn) confirmBtn.disabled = false;
        return;
      }
      if (e.target.closest('#trf-confirm')) { confirmTransferTable(); return; }
      if (e.target.closest('#trf-cancel') || e.target === $('#transfer-table-modal')) {
        $('#transfer-table-modal').classList.remove('is-open');
        return;
      }
    });

    /* ---------- Merge Table modal ---------- */
    let mrgSourceId = null;
    let mrgSelectedTargetId = null;

    $('#merge-table-modal').addEventListener('click', (e) => {
      const card = e.target.closest('[data-mrg-target]');
      if (card) {
        mrgSelectedTargetId = card.dataset.mrgTarget;
        renderMergeTableGrid();
        const btnText = $('#mrg-btn-text');
        if (btnText) btnText.textContent = `Fusionner avec ${mrgSelectedTargetId}`;
        const confirmBtn = $('#mrg-confirm');
        if (confirmBtn) confirmBtn.disabled = false;
        return;
      }
      if (e.target.closest('#mrg-confirm')) { confirmMergeTable(); return; }
      if (e.target.closest('#mrg-cancel') || e.target === $('#merge-table-modal')) {
        $('#merge-table-modal').classList.remove('is-open');
        return;
      }
    });

    /* ---------- Menu tab ---------- */

    /* ── Une carte vide n'est pas une carte pas encore arrivée ─────────────
       « Carte pas encore composée » s'affichait AVANT la première réponse,
       et aussi quand le serveur était injoignable : le serveur lisait qu'il
       n'y avait rien à vendre. Trois états désormais : en chargement,
       injoignable, et réellement vide (le serveur a répondu sans plat). */

    /* « Souvent avec… » : l'article que les tickets de ce commerce associent
       le plus souvent au dernier plat pris pour cette table (calcul serveur
       sur 28 jours, functions/api/pairs.js). Jamais un article déjà pris pour
       la table, jamais un article qu'on ne peut pas vendre seul en ce moment.
       Le « + » passe par le même chemin qu'un toucher sur la carte du plat. */

    /* ---------- Options sheet — forced before a dish with groups joins the order ---------- */
    let optDraft = null;  // { itemId, sel: { groupId: value | Set | bool } }

    /* Push a configured line (stacking identical configs that have no manual note). */

    $('#opt-modal').addEventListener('click', (e) => {
      if (e.target === $('#opt-modal') || e.target.closest('#opt-cancel')) { closeOptionsSheet(); return; }
      if (e.target.closest('#opt-confirm')) { confirmOptions(); return; }
      const pill = e.target.closest('.opt-pill');
      if (!pill || !optDraft || !optionGroups[pill.dataset.optGroup]) return;
      const g = pill.dataset.optGroup, val = pill.dataset.optVal, def = optionGroups[g];
      if (def.kind === 'multi') { const s = optDraft.sel[g]; s.has(val) ? s.delete(val) : (!(def.max > 0) || s.size < def.max) && s.add(val); }
      else if (def.kind === 'toggle') optDraft.sel[g] = !optDraft.sel[g];
      else optDraft.sel[g] = (optDraft.sel[g] === val ? null : val);
      svOptSync();   // sur place : reconstruire la feuille à chaque toucher la faisait bouger sous le doigt
    });

    /* ---------- Formule / Menus Composés Sheet ---------- */
    let fmlDraft = null;

    /* ── LE CAFÉ INCLUS A AUSSI SA QUESTION ─────────────────────────────
       Browse, 2026-10-05 : l'Espresso d'une formule brunch porte, vendu seul,
       un choix obligatoire « Hot or Ice ». La feuille de formule ne le posait
       pas, donc le bar recevait « Espresso » sans savoir s'il était glacé (et
       le serveur refusait la commande avant 5fb4d383). La question est posée
       ici, sous le choix, pour chaque article inclus qui porte un choix unique
       obligatoire. Pas de prix affiché : un article inclus ne facture pas ses
       options (functions/api/order/_lib.js · formula-part à 0). */

    $('#formula-modal').addEventListener('click', (e) => {
      if (e.target === $('#formula-modal') || e.target.closest('#fml-cancel')) {
        closeFormulaSheet();
        return;
      }
      if (e.target.closest('#fml-confirm')) {
        confirmFormula();
        return;
      }
      const childPill = e.target.closest('[data-fml-child-group]');
      if (childPill && fmlDraft) {
        const [sid, itemId] = String(childPill.dataset.fmlChild || '').split('|');
        const chosen = fmlChildSel(fmlDraft.activeUnit, sid, itemId);
        const g = childPill.dataset.fmlChildGroup, val = childPill.dataset.fmlChildVal;
        chosen[g] = chosen[g] === val ? undefined : val;
        renderFormulaSheet(false); return;
      }
      const optPill = e.target.closest('[data-fml-opt-group]');
      if (optPill && fmlDraft) {
        const g=optPill.dataset.fmlOptGroup, val=optPill.dataset.fmlOptVal, def=optionGroups[g];
        if(def.kind==='multi'){const s=fmlDraft.optSel[g];s.has(val)?s.delete(val):(!(def.max>0)||s.size<def.max)&&s.add(val);}
        else if(def.kind==='toggle') fmlDraft.optSel[g]=!fmlDraft.optSel[g];
        else fmlDraft.optSel[g]=fmlDraft.optSel[g]===val?null:val;
        renderFormulaSheet(false); return;
      }
      const unitBtn = e.target.closest('[data-fml-unit]');
      if (unitBtn && fmlDraft) {
        fmlDraft.activeUnit = Number(unitBtn.dataset.fmlUnit);
        renderFormulaSheet(false);
        return;
      }
      const sameBtn = e.target.closest('[data-fml-same]');
      if (sameBtn && fmlDraft) {
        const u0 = fmlDraft.units[0];
        for (let i = 1; i < fmlDraft.totalUnits; i++) {
          fmlDraft.units[i] = {};
          Object.keys(u0).forEach(k => {
            fmlDraft.units[i][k] = new Set(u0[k]);
          });
          fmlDraft.childSel[i] = JSON.parse(JSON.stringify(fmlDraft.childSel[0] || {}));
        }
        renderFormulaSheet(false);
        toast('Choix dupliqués pour toutes les portions');
        return;
      }
      const expandBtn = e.target.closest('[data-fml-expand]');
      if (expandBtn && fmlDraft) {
        const sid = expandBtn.dataset.fmlExpand;
        fmlDraft.collapsedSlots[sid] = false;
        fmlDraft.activeSlotId = sid;
        renderFormulaSheet(false);
        return;
      }
      const chip = e.target.closest('.fml-chip');
      if (chip && fmlDraft) {
        if (chip.classList.contains('disabled')) return;
        const sid = chip.dataset.fmlSlot;
        const itemId = chip.dataset.fmlItem;
        const item = menuItems.find(m => m.id === fmlDraft.itemId);
        if (!item || !item.formula) return;
        const slot = item.formula.slots.find(s => s.id === sid);
        if (!slot) return;

        const curUnitSlots = fmlDraft.units[fmlDraft.activeUnit];
        if (!curUnitSlots[sid]) curUnitSlots[sid] = new Set();
        const sel = curUnitSlots[sid];
        const max = slot.max != null ? slot.max : 1;

        if (max === 1) {
          if (sel.has(itemId)) {
            if ((slot.min != null ? slot.min : 1) === 0) sel.delete(itemId);
          } else {
            sel.clear();
            sel.add(itemId);
          }
        } else {
          if (sel.has(itemId)) {
            sel.delete(itemId);
          } else {
            if (sel.size < max) sel.add(itemId);
          }
        }

        const satisfied = isFmlSlotSatisfied(slot, sel);
        if (satisfied) {
          const nextIncomplete = item.formula.slots.find(s => !isFmlSlotSatisfied(s, curUnitSlots[s.id]));
          if (nextIncomplete) {
            fmlDraft.activeSlotId = nextIncomplete.id;
          }
        }

        renderFormulaSheet(false);
      }
    });

    /* Menu-card +/- — + adds a unit, - removes from the plain line (else the last). */

    $('#menu-grid').addEventListener('click', (e) => {
      const step = e.target.closest('.step-btn');
      if (step) {
        if (!menuContextId) { toast('Sélectionnez une table d\'abord'); return; }
        const card = step.closest('.menu-item');
        changeMenuQty(menuContextId, card.dataset.menuId, step.dataset.step === 'inc' ? 1 : -1);
        return;
      }
      const card = e.target.closest('.menu-item');
      if (card) {
        if (!menuContextId) { toast('Sélectionnez une table d\'abord'); return; }
        const id = card.dataset.menuId;
        if (itemHasFormula(id)) openFormulaSheet(id);
        else if (itemHasOptions(id)) openOptionsSheet(id);
        else addToTableOrder(menuContextId, id);
        return;
      }
    });

    $('#cat-pills').addEventListener('click', (e) => {
      const c = e.target.closest('[data-cat]');
      if (!c) return;
      activeCat = c.dataset.cat;
      activeSub = null;
      renderCatPills();
      renderMenu();
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('#menu-context-close')) {
        menuContextId = null;
        renderMenuContext();
        renderMenu();
        renderCartBar();
      }
    });

    $('#menu-pair-chip').addEventListener('click', (e) => {
      if (!menuContextId) return;
      const add = e.target.closest('[data-pair-add]');
      if (add) {
        const id = add.dataset.pairAdd;
        if (itemHasFormula(id)) openFormulaSheet(id);
        else if (itemHasOptions(id)) openOptionsSheet(id);
        else addToTableOrder(menuContextId, id);
        return;
      }
      const no = e.target.closest('[data-pair-dismiss]');
      if (no) {
        try { KiwiPairs.dismiss('table:' + menuContextId, no.dataset.pairDismiss); } catch (_) {}
        renderCartBar();
      }
    });

    // Tap the cart bar → go back to table detail
    $('#menu-cart-bar').addEventListener('click', () => {
      if (!menuContextId) return;
      activeTableId = menuContextId;
      showScreen('screen-table');
      renderTableDetail();
      lucide.createIcons();
    });

    /* ===========================================================
       SCHEDULE + HOURS — profil tab (Mon..Sun)
       -----------------------------------------------------------
       Per-role weekly schedule and rolling hours-worked. Yassir sees
       his evening service shifts; Mounir sees day shifts. The today
       cell highlights live and the hours-today tile reflects the
       current shift's elapsed time.
       =========================================================== */
    const SCHEDULE_DATA = {
      yassir: {
        // Mon → Sun
        week: [
          { in: '17:00', out: '23:00' },
          { in: '17:00', out: '23:00' },
          null,
          { in: '17:00', out: '23:00' },
          { in: '11:00', out: '23:00' },
          { in: '11:00', out: '23:00' },
          { in: '11:00', out: '19:00' },
        ],
        monthHours: '142h 30',
      },
      mounir: {
        week: [
          { in: '08:00', out: '16:00' },
          { in: '08:00', out: '16:00' },
          { in: '08:00', out: '16:00' },
          null,
          { in: '08:00', out: '16:00' },
          { in: '08:00', out: '16:00' },
          null,
        ],
        monthHours: '156h 00',
      },
    };

    let scheduleMonthCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    $('#kg-month-open').addEventListener('click', () => {
      const now = employeeCivilDate(); scheduleMonthCursor = new Date(now.getFullYear(), now.getMonth(), 1);
      renderMonthSchedule(); $('#month-schedule-modal').classList.add('is-open');
    });
    $('#kg-month-prev').addEventListener('click', () => { scheduleMonthCursor.setMonth(scheduleMonthCursor.getMonth() - 1); renderMonthSchedule(); });
    $('#kg-month-next').addEventListener('click', () => { scheduleMonthCursor.setMonth(scheduleMonthCursor.getMonth() + 1); renderMonthSchedule(); });
    $('#kg-month-close').addEventListener('click', closeMonthSchedule);
    $('#month-schedule-modal').addEventListener('click', (event) => { if (event.target === $('#month-schedule-modal')) closeMonthSchedule(); });

    let hoursHistoryCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    $('#kg-hours-open').addEventListener('click', () => {
      const now = employeeCivilDate(); hoursHistoryCursor = new Date(now.getFullYear(), now.getMonth(), 1);
      renderHoursHistory(); $('#hours-history-modal').classList.add('is-open');
    });
    $('#hours-history-prev').addEventListener('click', () => { hoursHistoryCursor.setMonth(hoursHistoryCursor.getMonth() - 1); renderHoursHistory(); });
    $('#hours-history-next').addEventListener('click', () => { hoursHistoryCursor.setMonth(hoursHistoryCursor.getMonth() + 1); renderHoursHistory(); });
    $('#hours-history-close').addEventListener('click', closeHoursHistory);
    $('#hours-history-modal').addEventListener('click', (event) => { if (event.target === $('#hours-history-modal')) closeHoursHistory(); });

    $$('[data-app-reload]').forEach((button) => {
      button.addEventListener('click', () => window.location.reload());
    });

    setInterval(updateShiftMeta, 30000);

    /* Tick elapsed minutes for occupied tables */
    setInterval(() => {
      Object.keys(tables).forEach(id => {
        const t = tables[id];
        if (t.status === 'ka-yaklo' || t.status === 'bgha-ykhlass' || t.status === 'ka-tkhdam') {
          svSetTable(id, { elapsed: t.openedTs
            ? Math.max(0, Math.floor((Date.now() - t.openedTs) / 60000))
            : t.elapsed + 1 });
        }
      });
      if (currentTab === 'tables') svWhenIdle('tables', () => { if (currentTab === 'tables') renderTables(); });
      svWhenIdle('detail', () => {
        if (activeTableId && $('#screen-table').classList.contains('is-active')) renderTableDetail();
      });
    }, 60000);

    /* ---------- Payment Choice modal ---------- */
    let payTableId = null;
    const tableClients = new Map();
    /* One id per physical BILL, never per physical table. Reusing `ref: 3` as
       the sale id meant every later settlement of table 3 looked like a retry
       of the first one and INSERT OR IGNORE silently dropped it. The id remains
       stable while a payment is being retried, then a newly opened bill gets a
       new id. */
    const employeePaymentRefs = new Map();
    let servicePaymentTally = () => {};
    /* ── L'IDENTIFIANT DE PAIEMENT DOIT SURVIVRE À UN RECHARGEMENT ───────────
     * C'est la clé d'idempotence de /api/sale : le même identifiant rejoué ne
     * crée pas de deuxième vente (INSERT OR IGNORE). Il ne vivait qu'en
     * mémoire, donc il ne survivait pas à un F5, à un onglet que iOS recycle en
     * arrière-plan, ni à une déconnexion.
     *
     * Le scénario coûteux : le règlement échoue APRÈS que la vente est
     * enregistrée, le serveur recharge l'application — le geste naturel devant
     * une erreur — et repaie la table. Identifiant neuf, donc deuxième vente :
     * la recette du soir compte le couvert deux fois. Le serveur ne peut pas le
     * voir, et le patron le découvre au rapport Z.
     *
     * On l'écrit donc à côté de la table qu'il solde. Il est effacé au
     * paiement confirmé et à la déconnexion — jamais à l'échec, qui est
     * exactement le moment où il faut le garder. */
    const EMP_PAY_REFS_KEY = 'kiwiEmployeePaymentRefs';

    /* Une clé par établissement : un serveur qui change de boutique ne doit pas
       rejouer l'identifiant d'une table portant le même numéro ailleurs. */

    /* Le serveur a encaissé ce qui était dû au moment du paiement, mais une
       commande est arrivée entre-temps (un dessert entre deux parts d'un
       partage, une vente en file d'attente) : il solde les commandes payées et
       garde la table ouverte pour le reste. On ne libère donc rien : la table
       repasse en « addition demandée » avec le seul reste, et le prochain
       encaissement prend un identifiant neuf (rejouer l'ancien serait
       dédupliqué comme la même vente). */

    let serviceClientRows = [];

    serveurPayChoiceEvents();

    /* ---------- CARD modal ---------- */
    let splitPayCallback = null;
    let cardSuccessTimer = null;
    let cardFootTimer = null;
    const cardModal = $('#card-modal');
    const reader = {
      disc: $('#reader-disc'),
      status: $('#reader-status'),
      method: $('#reader-method'),
      txn: $('#reader-txn'),
      actions: $('#card-actions'),
      foot: $('#card-foot'),
    };

    /* ── LE LECTEUR CARTE N'EXISTE PAS SUR LE TÉLÉPHONE ─────────────────────
       Deux secondes après l'ouverture, la feuille affichait « Carte approuvée »
       et un numéro « TXN #KW-28xxx » tiré au hasard, puis le serveur enregistrait
       un paiement carte que personne n'avait vu passer. Pire : toucher le fond
       de la feuille PENDANT l'attente soldait la table. En session réelle, le
       serveur encaisse sur le terminal du commerce et CONFIRME lui-même ; rien
       n'est inventé, rien ne se solde sans ce geste. La démo garde sa mise en
       scène. */
    let cardApproved = false;
    const cardConfirmBtn = $('#card-confirm');

    serveurCardEvents();

    /* ---------- CASH modal ---------- */
    let cashAmountOverride = null;
    const cashModal = $('#cash-modal');
    const cashInput = $('#cash-received');
    const cashRendu = $('#cash-rendu');
    const cashRenduVal = $('#cash-rendu-val');
    const cashConfirm = $('#cash-confirm');
    const cashStepInput = $('#cash-step-input');
    const cashStepSuccess = $('#cash-step-success');
    const cashSuccessRendu = $('#cash-success-rendu');

    /* « Confirmer » ENREGISTRE la vente ; « Fermer » ne fait que fermer.
       Avant, l'écran disait « Espèces confirmées » dès « Confirmer », et la
       vente ne partait qu'au « Fermer » suivant : une app fermée, un
       téléphone verrouillé ou un appel entre les deux, et l'argent encaissé
       n'existait nulle part. Le succès ne s'affiche qu'une fois le serveur
       d'accord ; un refus laisse la feuille ouverte, montant intact. */
    let cashSettled = false;
    let cashPay = null;                      // paiement d'une part (addition partagée)
    serveurCashEvents();

    /* ---------- Mark paid ---------- */
    const employeePaymentsInFlight = new Set();

    /* ---------- SPLIT BILL ---------- */
    /* Regroupe l'addition par plat pour le partage. Deux plats du même nom à
       des prix différents (une formule avec ou sans supplément) se fondaient
       au prix du premier : chacun payait la moyenne et les lignes mentaient.
       Un autre prix garde sa propre carte et son nom de base. */

    /* Argent en centimes entiers, comme le serveur et table-settlement.js :
       totalCents ici, amountCents / tipCents sur chaque part. Seuls les prix
       unitaires du menu (itemTotals) et les lignes de ticket restent en
       dirhams, et chaque passage de l'un à l'autre se fait à un seul endroit. */
    const splitState = {
      tableId: null,
      totalCents: 0,
      itemTotals: {},     // { itemName: { totalQty, unitPrice } }
      splitMode: 'egal',
      numParts: 2,
      tipMode: '0',
      customTipPct: 0,
      numConvives: 2,
      perConvive: {},     // { conviveNum: { itemName: qty } }
      activeConvive: 1,
      flow: null,
    };

    /* Persisted splits per table — survives modal close, table switch, etc.
       Allows the server to start a split, dismiss the modal, help other
       customers, and come back to keep encaisser. */
    const tableSplits = new Map();  // tableId → { mode, parts, paidCount, total }

    /* ---- Par article helpers ---- */

    /* ---- Par article renderers ---- */

    /* Backward-compat stubs (legacy callers no-op) */

    serveurSplitEvents();

    /* ---------- Bootstrap ---------- */
    /* La carte d'abord depuis le miroir (instantanée, hors ligne comprise), puis
       depuis le serveur ; et au retour sur l'onglet, parce qu'un serveur repose
       sa tablette entre deux tables et que c'est là que le patron change un prix. */
    try { svRebuildCarte(); svFetchCarte(); } catch (_) {}
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { try { svFetchCarteNow(); } catch (_) {} }
    });
    document.addEventListener('kiwi-paired', () => { try { svFetchCarteNow(); } catch (_) {} });
    document.addEventListener('DOMContentLoaded', () => {
      if (window.lucide) lucide.createIcons();
    });
    window.addEventListener('load', () => {
      if (window.lucide) lucide.createIcons();
    });

    /* =========================================================
       === Gamification layer ===
       Profil cards · Carte du soir · rank chip.
       Read-only over existing state; banked to localStorage.
       Touches nothing in the PIN, tables, menu, cart or payment
       flows — it wraps markTablePaid/renderProfil as pass-throughs
       and intercepts the clock-out button upstream (capture phase).
       ========================================================= */
    serveurShiftReport();

    /* The employee portal owns its authentication. Restore an existing session;
       otherwise stay on this page and show the email + PIN form. Never bounce
       back to the owner login screen — that circular redirect was the reason a
       valid employee could not get into the app. */
    if (!SV_DEMO) {
      window.addEventListener('load', function () {
        if (!window.KiwiEmployeeLive) { $('#employee-login-error').textContent = 'Service momentanément indisponible.'; return; }
        window.KiwiEmployeeLive.refresh().then(function (data) {
          openEmployeeSession(data);
        }).catch(function () {
          showScreen('screen-pin');
          const email = $('#employee-email'); if (email) email.focus();
        });
      });
    }
