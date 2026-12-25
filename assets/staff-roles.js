/* Kiwi — the staff-role catalogue.
 *
 * ONE list, two readers:
 *   · the operator console (kiwi-admin.html) OFFERS these roles when it files a
 *     staff PIN, picked by the client's type of activity;
 *   · the staff apps (kiwi-serveur.html today) ACT on them — a cook and a
 *     cashier are employees, not waiters, and must not open the floor interface.
 *
 * Keeping both readers on one file is the point: if the console can hand out
 * "Cuisinier" and the waiter app has never heard of it, the cook walks straight
 * into the tables view. A role is only ever as good as the app that honours it.
 *
 * The STORED value is the lowercase id (D1 `staff_pins.role` is 24 chars); the
 * label is display only. Never rename an id — a PIN filed last month still
 * carries the old one.
 *
 * Fail-soft: this file adds capability, it never gates. If it fails to load, the
 * console falls back to its four legacy roles and the waiter app to its previous
 * serveur/plongeur rule — see the guards at each call site.
 */
(function () {
  'use strict';

  var LABELS = {
    serveur:'Serveur', chefrang:'Chef de rang', maitre:'Maître d’hôtel', barman:'Barman',
    cuisinier:'Cuisinier', chef:'Chef de cuisine', commis:'Commis', plongeur:'Plongeur',
    caisse:'Caisse', accueil:'Hôte d’accueil', barista:'Barista', patissier:'Pâtissier',
    equipier:'Équipier', grillardin:'Grillardin', preparateur:'Préparateur', livreur:'Livreur',
    boulanger:'Boulanger', pizzaiolo:'Pizzaïolo',
    conseiller:'Vendeur conseil', vendeur:'Vendeur', magasinier:'Magasinier',
    merch:'Visual merchandiser', reassort:'Réassortisseur', rayon:'Responsable rayon',
    titulaire:'Pharmacien titulaire', pharmacien:'Pharmacien assistant', fleuriste:'Fleuriste',
    praticien:'Praticien·ne', masseur:'Masseur', esthetique:'Esthéticienne', manucure:'Manucure',
    reception:'Réceptionniste', coiffeur:'Coiffeur', coloriste:'Coloriste', barbier:'Barbier',
    coach:'Coach sportif', coachperso:'Coach personnel', coursco:'Cours collectifs',
    entretien:'Agent d’entretien', concierge:'Concierge', gouvernante:'Gouvernante',
    menage:'Ménage & étages', bagagiste:'Bagagiste', veilleur:'Veilleur de nuit',
    manager:'Manager', proprietaire:'Propriétaire',
  };

  // Every business has a boss, so these close every list. Trade roles come
  // first: option one is the default, and it should be the hire you add most.
  var UNIVERSAL = ['manager', 'proprietaire'];

  // Keyed on the SUBTYPE, not the base vertical — a boulangerie hires boulangers
  // and a pharmacie hires préparateurs; neither is a relabeled restaurant.
  var BY_TYPE = {
    restaurant: ['serveur','chefrang','maitre','barman','cuisinier','chef','commis','plongeur','caisse','accueil'],
    cafe:       ['barista','serveur','caisse','patissier','plongeur','accueil'],
    fastfood:   ['equipier','caisse','grillardin','preparateur','livreur','plongeur'],
    bakery:     ['vendeur','boulanger','patissier','commis','caisse'],
    pizzeria:   ['pizzaiolo','serveur','livreur','commis','caisse','plongeur'],
    foodtruck:  ['equipier','cuisinier','caisse','livreur'],
    boutique:   ['conseiller','caisse','magasinier','merch'],
    epicerie:   ['vendeur','caisse','magasinier','reassort','rayon'],
    pharmacie:  ['titulaire','pharmacien','preparateur','conseiller','caisse'],
    fleuriste:  ['fleuriste','vendeur','caisse','livreur'],
    spa:        ['praticien','masseur','esthetique','manucure','reception','caisse'],
    coiffure:   ['coiffeur','coloriste','barbier','esthetique','manucure','reception','caisse'],
    sport:      ['coach','coachperso','coursco','reception','caisse','entretien'],
    hotel:      ['reception','concierge','gouvernante','menage','bagagiste','veilleur','serveur','caisse'],
    autre:      ['vendeur','caisse','magasinier','equipier'],
  };

  /* ── Who works the floor ────────────────────────────────────────────────────
   * The waiter app takes orders, fires them to the kitchen and settles bills.
   * Only floor service and management do that job. A cuisinier, a caissier, a
   * magasinier, a coiffeuse — they clock in on the same terminal and need their
   * shift, their hours and their profile, nothing more. Anyone NOT in this list
   * and known to the catalogue gets the restricted view. */
  var SERVICE = ['serveur','chefrang','maitre','barman','accueil','manager','proprietaire'];

  /* ── Values written by other surfaces ───────────────────────────────────────
   * A stored role does not always come from the console. The onboarding wizard
   * writes owner/manager/staff, and the Équipe page publishes the job title or
   * the department itself ("Caissier", "Sous-chef", "Plonge"). Map what we can
   * recognise onto a catalogue id so those people are judged on the same rule.
   * `staff` is deliberately absent: the wizard grants it "caisse, commandes &
   * salle", so it stays a full-access value and nobody loses access they have
   * today. */
  var ALIASES = {
    owner:'proprietaire', admin:'manager', direction:'proprietaire', management:'manager',
    gerant:'manager', gerante:'manager', patron:'proprietaire', patronne:'proprietaire',
    responsable:'manager', 'responsable rayon':'manager', directeur:'proprietaire', directrice:'proprietaire',
    caissier:'caisse', caissiere:'caisse', cashier:'caisse',
    'sous-chef':'chef', 'sous chef':'chef', cuisine:'cuisinier', plonge:'plongeur',
    salle:'serveur', service:'serveur', bar:'barman', comptoir:'barista', sommelier:'serveur',
    patisserie:'patissier', 'aide-patissier':'patissier', fournil:'boulanger',
    'preparateur en pharmacie':'preparateur', preparation:'preparateur',
    vente:'vendeur', vendeuse:'vendeur', stock:'magasinier', rayons:'rayon', vitrine:'merch',
    coiffeuse:'coiffeur', coiffure:'coiffeur', maquilleuse:'esthetique',
    esthetique:'esthetique', massage:'masseur', masseuse:'masseur',
    'femme de chambre':'menage', 'valet de chambre':'menage',
    'vendeuse conseil':'conseiller', conseillere:'conseiller', 'conseiller de vente':'conseiller',
    'conseillere de vente':'conseiller', libraire:'vendeur', pharmacienne:'pharmacien',
    'pharmacien titulaire':'titulaire', 'pharmacien assistant':'pharmacien',
    'agent de reception':'reception', reception:'reception',
    'equipier polyvalent':'equipier', 'equipier food truck':'equipier',
  };

  /* Compare on meaning, not on typography: "Maître d'hôtel", "maitre d’hotel"
   * and "MAITRE D'HOTEL" are one role. Strip accents, unify apostrophes, fold
   * whitespace. */
  function norm(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {}
    return s.replace(/[’`´]/g, "'").replace(/\s+/g, ' ');
  }

  // normalised label → id, so a published job title resolves like an id.
  var BY_LABEL = {};
  Object.keys(LABELS).forEach(function (id) { BY_LABEL[norm(LABELS[id])] = id; });

  var SERVICE_SET = {};
  SERVICE.forEach(function (id) { SERVICE_SET[id] = true; });

  /* The catalogue id behind any stored value, or '' when we genuinely do not
   * know it. '' is not a failure — it means "leave this one alone". */
  function idOf(raw) {
    var n = norm(raw);
    if (!n) return '';
    if (LABELS[n]) return n;                       // already an id
    if (BY_LABEL[n]) return BY_LABEL[n];           // a label or job title
    if (ALIASES[n]) return ALIASES[n];             // another surface's wording
    return '';
  }

  /* Machine tokens other surfaces store. They must never be shown as-is — a
   * badge reading "STAFF" or "OWNER" is not a job. Everything else a human typed
   * is left exactly as they typed it (see label). */
  var TOKENS = { owner:'Propriétaire', staff:'Équipe', admin:'Manager', cashier:'Caissier' };

  /* Expand an id or a machine token; otherwise show the words as written.
   * Deliberately NOT idOf(): that resolves "Coiffeuse" to the coiffeur role for
   * the access decision, which is right — but printing "Coiffeur" on her badge
   * would overwrite the title her employer chose. Access normalises, display
   * does not. */
  function label(raw) {
    var n = norm(raw);
    if (!n) return 'Équipe';                       // never render a blank chip
    if (LABELS[n]) return LABELS[n];
    if (TOKENS[n]) return TOKENS[n];
    return String(raw).trim();
  }

  function forType(typeId) {
    return (BY_TYPE[typeId] || BY_TYPE.autre).concat(UNIVERSAL);
  }

  /* Does this person work the floor? Unknown values answer YES on purpose: they
   * predate the catalogue (a hand-typed role, the wizard's `staff`) and their
   * holders open the full app today. Taking access away from someone who has it
   * is the worse failure — the console assigns a known role and that person is
   * then judged correctly. */
  /* « Commis » est un aide, en cuisine, au bar ou en salle : c'est son
   * département qui dit où (Browse, 22 nov. 2026 : Fatima, commis au Bar, ne
   * pouvait pas ouvrir de tables). Un commis de Bar ou de Salle sert ; un commis
   * de Cuisine, ou sans département connu, reste hors salle. Miroir serveur :
   * functions/auth/_lib.js › employeeWorksFloor. */
  function isService(raw, department) {
    var id = idOf(raw);
    if (!id) return true;
    if (id === 'commis' && department) { var d = idOf(department); return !!(d && SERVICE_SET[d]); }
    /* Un caissier prend déjà les commandes à la caisse : l'appli serveur ne lui
     * donne rien de plus. Browse, 6 déc. 2026 : toute l'équipe de salle est
     * « Caissier », personne ne pouvait commander depuis son téléphone. */
    if (id === 'caisse') return true;
    return !!SERVICE_SET[id];
  }

  /* ── Who may open the register ──────────────────────────────────────────────
   * Employee access and till access are deliberately different permissions.
   * Every employee's PIN opens their schedule/clock-in app; only a cashier,
   * manager or owner opens the caisse. An allow-list is essential here: a new
   * job title must not silently become a financial permission. `staff` is kept
   * solely for old onboarding rosters that predate explicit job assignments. */
  var TILL = ['caisse', 'manager', 'proprietaire',
    /* Counter sellers (owner report, 30 Oct 2026): a boutique's Vendeur
     * conseil rings up the sale. Mirror of functions/auth/_lib.js ›
     * employeeRoleOpensTill, held equal by tools/till-role-parity-test.mjs. */
    'vendeur', 'conseiller', 'titulaire', 'pharmacien', 'fleuriste', 'reception', 'equipier', 'barista'];
  var TILL_SET = {};
  TILL.forEach(function (id) { TILL_SET[id] = true; });

  function opensTill(raw) {
    var token = norm(raw);
    /* Responsable rayon (the console stores its id, « rayon »): the server
       already let it in and the till refused it. Named here, not through the
       id, so the « Rayons » department (shelf work) still opens nothing. */
    if (token === 'responsable rayon' || token === 'rayon') return true;
    if (token === 'staff' || token === 'owner' || token === 'admin' || token === 'direction' || token === 'proprietaire' || token === 'manager' || token === 'gerant' || token === 'patron') return true;
    var id = idOf(raw);
    return !!(id && TILL_SET[id]);
  }

  /* Does the roster the till just read still vouch for a cached offline
   * identity? The roster's row id changes whenever the team is published again
   * (each publication writes fresh rows), so an id match proves the very code
   * that was verified is still the current one. The role must match too: a
   * demoted manager keeps no manager verifier. Older servers send no id; then
   * the name must be unique on the roster and match with its role. Pure: the
   * caisse (caisse-pairing.js) owns the storage. */
  function rosterHolds(pins, staff) {
    if (!staff) return false;
    var key = function (n) { return String(n || '').trim().toLowerCase(); };
    var role = key(staff.role), id = String(staff.id || '');
    var rows = (Array.isArray(pins) ? pins : []).filter(Boolean);
    if (rows.some(function (p) { return p.id; })) {
      return !!id && rows.some(function (p) { return String(p.id) === id && key(p.role) === role; });
    }
    var named = rows.filter(function (p) { return key(p.name) === key(staff.name); });
    return !!key(staff.name) && named.length === 1 && key(named[0].role) === role;
  }

  window.KiwiRoles = {
    LABELS: LABELS, BY_TYPE: BY_TYPE, UNIVERSAL: UNIVERSAL, SERVICE: SERVICE, TILL: TILL,
    forType: forType, label: label, isService: isService, opensTill: opensTill,
    idOf: idOf, norm: norm, rosterHolds: rosterHolds,
  };
})();
