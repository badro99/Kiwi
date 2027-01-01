/* assets/admin/console-kit.js · la boîte à outils de la console opérateur (kiwi-admin.html).
   Tirée telle quelle du script en ligne de la page, sans rien changer à ce que fait le code :
   les petits outils d’écran (h, clear, notify, modal…), le registre des métiers, des rôles et
   des modules, les tarifs des paliers et les données de démonstration locale (seedMock et ses
   ventes). Elle ne lit rien de la console ; assets/admin/console.js reprend ces noms depuis
   window.KiwiAdminConsoleKit, son unique sortie. Chargée juste avant elle, sans defer. */
(function(){
  'use strict';

  // ── tiny hyperscript (no innerHTML anywhere) ───────────────────────────────
  function h(tag, props){
    var n = document.createElement(tag);
    if (props){
      for (var k in props){
        if (k === 'text') n.textContent = window.KiwiAdminI18n.text(props[k]);
        else if (k === 'class') n.className = props[k];
        else if (k.slice(0,2) === 'on') n.addEventListener(k.slice(2).toLowerCase(), props[k]);
        else if (props[k] != null && props[k] !== false) n.setAttribute(k, /^(title|aria-label|placeholder)$/.test(k) ? window.KiwiAdminI18n.text(props[k]) : props[k]);
      }
    }
    for (var i = 2; i < arguments.length; i++){
      var c = arguments[i];
      if (c == null || c === false) continue;
      n.appendChild(typeof c === 'string' ? document.createTextNode(props && props['data-admin-raw'] != null ? c : window.KiwiAdminI18n.text(c)) : c);
    }
    return n;
  }
  function clear(el){ while (el.firstChild) el.removeChild(el.firstChild); }
  var toastTimer = null;
  function notify(msg){
    var el = document.getElementById('op-toast');
    if (!el){ el = h('div', { id:'op-toast', class:'op-toast' }); document.body.appendChild(el); }
    el.textContent = window.KiwiAdminI18n.text(msg);
    // reflow so the transition replays even on back-to-back calls
    void el.offsetWidth; el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.classList.remove('show'); }, 2600);
  }
  /* Une boîte de dialogue, pour les gestes qu'on ne pose pas d'un clic. La
     console n'en avait pas : tout y était un bouton et un toast, ce qui va très
     bien pour couper un module et pas du tout pour effacer un établissement.
     Retourne { el, body, close } — l'appelant remplit `body`. */
  /* 23 octobre : la boîte n'était qu'un calque. Un lecteur d'écran n'y voyait
     pas de dialogue et le focus restait sur le bouton derrière le voile : au
     clavier, on tabulait dans la liste au lieu de la boîte de suppression.
     Elle se déclare dialogue, porte son titre, prend le focus (le champ que
     l'appelant y pose, sinon la croix) et le rend au bouton d'origine. */
  var modalSeq = 0;
  function modal(title, desc){
    var id = 'md-' + (++modalSeq);
    var back = document.activeElement;
    var body = h('div', { class:'md-body' });
    var card = h('div', { class:'md-card', role:'dialog', 'aria-modal':'true', 'aria-labelledby':id + '-t', 'aria-describedby':desc ? id + '-d' : null },
      h('div', { class:'md-title', id:id + '-t' }, title),
      desc ? h('div', { class:'md-desc', id:id + '-d' }, desc) : null,
      body);
    var el = h('div', { class:'md-back' }, card);
    function esc(e){ if (e.key === 'Escape') close(); }
    function close(){
      document.removeEventListener('keydown', esc);
      if (el.parentNode) el.parentNode.removeChild(el);
      if (back && back.isConnected && back.focus) { try { back.focus(); } catch(_){} }
    }
    el.addEventListener('click', function(e){ if (e.target === el) close(); });
    document.addEventListener('keydown', esc);
    card.appendChild(h('button', { class:'md-x', title:'Fermer', 'aria-label':'Fermer', onClick:close }, '×'));
    document.body.appendChild(el);
    setTimeout(function(){
      if (!el.parentNode) return;
      var first = card.querySelector('input, select, textarea') || card.querySelector('.md-x');
      if (first) first.focus();
    }, 0);
    return { el:el, body:body, close:close };
  }
  function refused(error){
    return window.KiwiAdminI18n.text(error && error.status === 409
      ? 'Conflit serveur. Votre saisie est conservée. Vérifiez les données puis réessayez.'
      : 'Enregistrement refusé. Votre saisie est conservée. Vérifiez les données puis réessayez.');
  }
  function fmt(n){ try { return (Math.round(n)||0).toLocaleString(window.KiwiAdminI18n.lang).replace(/\u202f/g, '\u00a0'); } catch(_) { return String(Math.round(n)||0); } }
  function ago(ts){
    if (!ts) return '·';
    var s = Math.max(0, Math.round((Date.now()-ts)/1000));
    if (s < 60) return window.KiwiAdminI18n.text('à l’instant');
    var m = Math.round(s/60); if (m < 60) return window.KiwiAdminI18n.text('il y a ' + m + ' min');
    var hh = Math.round(m/60); if (hh < 24) return window.KiwiAdminI18n.text('il y a ' + hh + ' h');
    return window.KiwiAdminI18n.text('il y a ' + Math.round(hh/24) + ' j');
  }

  // Business subtype (onboarding kiwiBizType) → its label + base vertical. The
  // base decides which module set the operator sees. Mirrors assets/onboarding.js
  // TYPES and assets/venues.js VERTICAL_SECTIONS — a boutique is NOT a relabeled
  // restaurant, so it shows boutique modules, never Plan de salle / KDS.
  // CINQUIÈME copie du registre des métiers (les autres : trades.js, onboarding.js,
  // interactive.js, hotel.js). Elle décide de deux choses ici : le libellé du métier
  // et, par `base`, QUELS MODULES la console propose. Un métier absent retombe sur
  // « restaurant » : le client « Maison » n'a longtemps eu ni son nom ni ses modules
  // boutique dans cette console, sans une seule erreur. À synchroniser avec
  // assets/trades.js — tools/pos-maison-test.mjs compare les deux listes.
  var TYPES = [
    { id:'restaurant', base:'restaurant', label:'Restaurant' },
    { id:'cafe',       base:'restaurant', label:'Café / Salon de thé' },
    { id:'fastfood',   base:'restaurant', label:'Fast-food / Snack' },
    { id:'bakery',     base:'restaurant', label:'Boulangerie / Pâtisserie' },
    { id:'pizzeria',   base:'restaurant', label:'Pizzeria' },
    { id:'traiteur',   base:'restaurant', label:'Traiteur' },
    { id:'foodtruck',  base:'restaurant', label:'Food truck' },
    { id:'boutique',   base:'boutique',   label:'Boutique' },
    { id:'epicerie',   base:'boutique',   label:'Épicerie / Supermarché' },
    { id:'pharmacie',  base:'boutique',   label:'Pharmacie' },
    { id:'librairie',  base:'boutique',   label:'Librairie / Papeterie' },
    { id:'fleuriste',  base:'boutique',   label:'Fleuriste' },
    { id:'maison',     base:'boutique',   label:'Maison' },
    { id:'pressing',   base:'boutique',   label:'Pressing / Blanchisserie' },
    { id:'spa',        base:'spa',        label:'Spa / Bien-être' },
    { id:'coiffure',   base:'spa',        label:'Salon de coiffure' },
    { id:'sport',      base:'spa',        label:'Salle de sport' },
    { id:'hotel',      base:'hotel',      label:'Hôtel / Riad' },
    { id:'autre',      base:'boutique',   label:'Autre activité' },
  ];
  function typeMeta(id){ for (var i=0;i<TYPES.length;i++) if (TYPES[i].id===id) return TYPES[i]; return null; }
  function typeLabel(id){ var t=typeMeta(id); return t ? t.label : ''; }

  // ── Staff roles, per type of activity ──────────────────────────────────────
  // The catalogue lives in assets/staff-roles.js because the console is not its
  // only reader: kiwi-serveur.html decides from the SAME list whether a PIN opens
  // the floor interface or only the shift-and-profile view. Handing out a role
  // the staff app has never heard of is how a cook ends up taking orders.
  // Fail-soft — if that file is missing (opened straight off disk, cache miss),
  // fall back to the four roles this panel always had, so PINs can still be filed.
  var LEGACY_FALLBACK = ['serveur', 'plongeur', 'caisse', 'manager'];
  var LEGACY_LABELS = { serveur:'Serveur', plongeur:'Plongeur', caisse:'Caisse', manager:'Manager' };
  function rolesForType(typeId){
    var R = window.KiwiRoles;
    return R ? R.forType(typeId) : LEGACY_FALLBACK.slice();
  }
  function roleLabel(raw){
    var R = window.KiwiRoles;
    if (R) return R.label(raw);
    var v = String(raw == null ? '' : raw).trim();
    return LEGACY_LABELS[v.toLowerCase()] || v || 'Équipe';
  }

  // ── The client's app, module by module ───────────────────────────────────
  // This list has to stay a mirror of the dashboard's sidebar: every entry a
  // client can see is a switch here, and every switch here hides a real entry
  // (the nav nodes carry data-feature="<key>" — the static ones in
  // dashboard.html, the per-trade ones in venues.js › renderVerticalSection).
  // A module in the sidebar with no switch is a module we can't sell or
  // withhold; a switch with no sidebar node is a lie to whoever flips it.
  //
  // Three bands: CORE (every trade), the trade's own section, then paid add-ons.
  // "Accueil" is deliberately absent — it is the dashboard itself, not a module,
  // and a client with no landing page has no app.
  var CORE_MODULES = [
    { key:'transactions', label:'Ventes & commandes' },
    { key:'crm',          label:'Clients & Marketing' },
    { key:'terminaux',    label:'Terminaux' },
    { key:'equipe',       label:'Équipe' },
    { key:'payroll',      label:'Planning' },
    { key:'reservations', label:'Réservations & RDV' },
    { key:'loyalty',      label:'Fidélité' },
  ];
  // Modules per base vertical (the sidebar sections in venues.js).
  // A missing type ⇒ restaurant (the historic default).
  var VERTICAL_MODULES = {
    restaurant: [
      { key:'tables',       label:'Plan de salle' },
      { key:'menu',         label:'Menu & modificateurs' },
      { key:'kds',          label:'Écran cuisine (KDS)',
        hint:'Affichage écran tablette du passe. Coupé, les imprimantes thermiques de cuisine continuent de fonctionner à l’identique.' },
      { key:'stock',        label:'Stock & approvisionnement' },
      { key:'finance',      label:'Analyse du menu' },
    ],
    boutique: [
      { key:'inventory',    label:'Inventaire produits' },
      { key:'categories',   label:'Catégories' },
      { key:'promos',       label:'Promotions & offres' },
      { key:'returns',      label:'Retours & échanges' },
    ],
    spa: [
      { key:'appointments', label:'Calendrier rendez-vous' },
      { key:'services',     label:'Services & forfaits' },
      { key:'practitioners',label:'Praticien·ne·s' },
      { key:'clients',      label:'Fiches clients' },
    ],
    hotel: [
      { key:'reception',    label:'Réception' },
      { key:'chambres',     label:'Plan des chambres' },
      { key:'sejours',      label:'Réservations & séjours' },
      { key:'menage',       label:'Ménage' },
      { key:'economat',     label:'Économat' },
      { key:'tarifs',       label:'Tarifs & occupation' },
      { key:'hotes',        label:'Clients & fidélité' },
      { key:'folios',       label:'Notes clients · folios' },
      { key:'canaux',       label:'Canaux & OTA' },
      { key:'hotelintel',   label:'Intelligence hôtel' },
    ],
  };
  var VERTICAL_TITLES = {
    restaurant: 'Restauration', boutique: 'Boutique',
    spa: 'Espace bien-être',    hotel: 'Hôtel',
  };
  // Paid add-ons — the ONLY modules that default to OFF. Everything above is part
  // of the interface a client already has, so an absent key means ON; an add-on is
  // the reverse, because switching it on has consequences outside the dashboard.
  // Order Pro turns a customer's phone into an ordering terminal against this
  // merchant, so it must never appear by accident: the key has to be explicitly
  // true. functions/api/menu.js and functions/api/order/index.js enforce the same
  // rule server-side — this switch is the UI for it, not the guard.
  // Options POSÉES À LA DEMANDE, par métier : des façons de travailler que tout
  // le monde n'a pas. Deux régimes cohabitent ici. Celles marquées `off` suivent
  // la règle des options payantes (la clé doit valoir explicitement true) : le
  // dépôt-vente en est une : la boutique vend une partie de son rayon pour le
  // compte de tiers, ses articles se marquent A (achetée ferme) ou B (au tiers),
  // et les ventes B sortent de sa recette. Proposer ce choix à une boutique qui
  // achète tout son stock, c'est une question de plus à chaque création
  // d'article, pour rien. Les autres sont ALLUMÉES par défaut (clé absente ⇒
  // on) et se coupent ici pour le commerçant qui n'en veut pas : les langues
  // supplémentaires de la carte ne coûtent rien à qui ne s'en sert pas.
  var OPTIN_MODULES = {
    restaurant: [
      { key:'menuLangs', label:'Menu en langues supplémentaires',
        hint:'Allumé par défaut. Le commerçant ajoute lui-même des traductions pour la carte QR publique ; à couper ici s’il n’en veut pas. La caisse et les écrans équipe restent en français, arabe et anglais.' },
      { key:'menuNutrition', label:'Valeurs nutritionnelles et allergènes sur la carte',
        hint:'Allumé par défaut. N’apparaît que pour les plats dont la recette est complète.' },
      { key:'serverPayments', label:'Encaissement par les serveurs',
        hint:'Allumé par défaut. Coupé, le bouton « Encaisser » disparaît du téléphone serveur et le paiement se prend à la caisse. Le serveur garde la demande d’addition et l’impression. Appliqué au prochain rafraîchissement du téléphone.' },
      { key:'floorCrew', label:'Équipe en salle (Équipe et Code de pointage)',
        hint:'Allumé par défaut. Pour les restaurants dont les serveurs prennent les commandes sur l’app serveur Kiwi et pointent avec le planning. Coupé, « Équipe » et « Code de pointage » disparaissent de la caisse, dans les deux designs. Appliqué au prochain chargement de la caisse.' },
      { key:'dishPhotosAI', label:'Photos IA des plats sur la caisse',
        hint:'Allumé par défaut. Les photos ajoutées par le commerçant dans Menu (tableau de bord) passent toujours en premier ; un plat sans photo prend une photo de la bibliothèque Kiwi. Coupé, la caisse ne montre que les photos du commerçant, et un plat sans photo reste en texte (nom et prix). Les deux designs. Appliqué au prochain chargement de la caisse.' },
      { key:'expenses', label:'Dépenses (registre du propriétaire)',
        hint:'Allumé par défaut (ouvert à tous, 30 nov. 2026). « Dépenses » dans le tableau de bord du propriétaire : l’argent entré, l’argent sorti (dépenses saisies, tickets scannés et retraits de la caisse classés automatiquement) et ce qui reste ce mois-ci. Réservé au propriétaire : ni la caisse ni les employés ne le voient. Coupé, l’entrée disparaît du tableau de bord : rien n’est effacé.' },
      { key:'serveurValidation', label:'Commandes des serveurs validées à la caisse', off:true,
        hint:'Éteint par défaut. Allumé, une commande envoyée depuis le téléphone d’un serveur sonne à la caisse et y attend : la caisse la valide (elle part alors en cuisine et au bar) ou la refuse. Le serveur ne peut pas la valider lui-même, et elle n’expire jamais toute seule. Appliqué à la prochaine commande.' },
      { key:'mallRestaurant', label:'Mall restaurants', off:true,
        hint:'Éteint par défaut. Pour un restaurant de food court, sans salle à lui : le client commande, paie, reçoit un bipeur et attend. Allumé, la caisse n’a plus de Salle ni de bouton « Envoyer en cuisine » ; « Sur place ou à emporter » est demandé à la fin, au paiement ; le bon de cuisine sort après le reçu du client ; chaque commande reçoit le premier bipeur libre (imprimé en grand sur le reçu et le bon, affiché sur le suivi À emporter et l’écran cuisine), libéré à « Remettre au client ». Les livraisons (Glovo, maison…) restent sur le même suivi. Une commande payée ne s’annule plus (« Annuler une vente » disparaît), elle se rembourse avec le code d’un responsable. Le nombre de bipeurs (1 à 20) se règle dans Paramètres › Commande au comptoir. Appliqué au prochain chargement de la caisse.' },
      { key:'blindCount', label:'Comptage à l’aveugle', off:true, onForMerchants:['jon-s-burgers-blue-tacos'],
        hint:'Éteint par défaut, allumé par défaut pour Jon’s Burgers. Seulement avec « Mall restaurants ». Allumé, la caisse ne dit plus combien il devrait y avoir dans le tiroir : à la clôture et à la passation, l’équipe compte et écrit ce qu’elle a trouvé, sans voir ni l’attendu ni l’écart. Les totaux qui permettraient de le deviner disparaissent aussi (caisse actuelle, totaux du jour, rapport Z imprimé). Le propriétaire en poste avec son code voit tout comme avant. Chaque clôture lui arrive en notification, même quand l’écart est de 0, et « Écarts de caisse », dans Rapport journalier, garde les écarts de chaque jour. Appliqué au prochain rafraîchissement de la caisse.' },
      { key:'floorLeaders', label:'App équipe · tables et menu pour la direction seulement', off:true, onForMerchants:['jon-s-burgers-blue-tacos'],
        hint:'Éteint par défaut, allumé par défaut pour Jon’s Burgers. Dans tous les restaurants, la cuisine et la plonge n’ont que Notifications et Profil dans l’app équipe. Allumé, c’est aussi le cas de la salle et de la caisse : seules les personnes des départements Management et Direction gardent les tables et le menu. Le serveur refuse aussi leurs commandes. Appliqué au prochain rafraîchissement du téléphone.' },
      { key:'cashierDiscount', label:'Remise sans code responsable', off:true,
        hint:'Éteint par défaut. Allumé, la personne en caisse applique une remise sur l’addition sans le code d’un responsable, y compris une remise nommée à 100 %. Elle est enregistrée sous son nom. La remise seule : offrir un article, rembourser, annuler, ouvrir le tiroir et sortir des espèces demandent toujours le code. Appliqué au prochain rafraîchissement de la caisse.' },
      { key:'courseMenu', label:'Course menu', off:true,
        hint:'Éteint par défaut. Pour un restaurant qui sert en entrée, plat, dessert. Chaque catégorie du Menu reçoit un service (Entrées, Plats, Desserts ou sans service pour les boissons, deviné d’après son nom et réglable dans le tableau de bord). Au premier envoi, la cuisine reçoit les entrées ; le bon imprimé annonce les plats et les desserts « EN ATTENTE ». Rien ne part tout seul, aucun minuteur : le serveur touche « Réclamer les plats » (caisse ou téléphone serveur) ou le chef touche « Lancer » sur l’écran cuisine, et un bon RÉCLAME sort avec son propre chrono. Un plat peut changer de service sur l’addition. Encaisser envoie tout ce qui attend encore. Appliqué au prochain chargement de la caisse, du téléphone serveur et de l’écran cuisine.' },
      { key:'tableStaysPaid', label:'Table réglée, clients encore à table', off:true, onForMerchants:['browse'],
        hint:'Éteint par défaut, allumé par défaut pour Browse. Pour un café où les clients paient puis restent assis, et recommandent souvent. Allumé, une table payée (caisse ou téléphone serveur) reste « Réglée » sur le plan, avec ses couverts, au lieu de redevenir libre. La toucher propose « Nouvelle commande » (même groupe, nouvelle addition) ou « Libérer la table » (ils sont partis) ; une commande par QR la rouvre aussi. Sans geste, elle se libère seule trente minutes après le paiement. Appliqué au prochain chargement de la caisse et du téléphone serveur.' },
      { key:'tillLock', label:'Verrouillage automatique de la caisse', off:true, onForMerchants:['browse','sweet-browse'],
        hint:'Éteint par défaut, allumé par défaut pour Browse et Sweet Browse. Pour un restaurant où plusieurs personnes partagent la même caisse. Allumé, après 5 minutes sans toucher l’écran, la caisse demande un code : la personne qui le tape est celle qui vend, et son nom part avec chaque vente (tableau de bord, reçu, rapport). La commande en cours reste où elle est, et les commandes de la salle continuent d’arriver et de s’imprimer pendant que la caisse est verrouillée. « Changer de caissier » verrouille tout de suite. Appliqué au prochain rafraîchissement de la caisse.' },
      { key:'stockPictures', label:'Stock en photos (commander et recevoir)', off:true,
        hint:'Éteint par défaut. Allumé, le bouton Stock de la caisse ouvre deux grandes portes, « Commander » et « Recevoir » : l’équipe touche les photos des articles que le patron a créés (légumes, viandes, sauces…), règle la quantité avec + et −, dans l’unité de la fiche fournisseur. Une commande arrive dans le tableau de bord (Stock › Commandes) et part au fournisseur sur WhatsApp ou en PDF, avec le logo et l’adresse du commerce. À la réception, « Tout est reçu » en un geste, ou ligne par ligne avec le prix payé ; un prix plus de 20 % au-dessus du dernier sonne la cloche du patron. L’ancien écran reste derrière « Stock détaillé ». Appliqué au prochain chargement de la caisse.' },
      { key:'sharedTeam', label:'Équipe partagée entre établissements', off:true,
        hint:'Éteint par défaut. Allumé sur ce magasin, l’équipe des autres établissements du même compte travaille aussi à sa caisse, avec les mêmes codes, et apparaît dans la passation. Rien n’est recopié : chaque personne garde une seule fiche, dans son magasin, et ses heures et son salaire y restent. Un code changé ou une personne retirée là-bas suit ici tout seul. Un caissier reste caissier. La caisse seulement, pas l’app serveur. Appliqué au prochain rafraîchissement de la caisse.' },
      { key:'simple_food_cost', label:'Coût simple (coût total dans la recette)', off:true,
        hint:'Éteint par défaut : le coût d’un plat vient des ingrédients de sa recette. Allumé, la recette (Menu › Recettes) a en plus une case « Coût total du plat » : le patron y écrit ce que le plat lui coûte, sans remplir les ingrédients, et les marges s’en servent. Les deux façons marchent ensemble, plat par plat. Éteint de nouveau, les coûts déjà écrits restent.' },
    ],
    boutique: [
      { key:'payVirement', label:'Paiement · Virement / Versement', group:'pay', hint:'Espèces et carte sont toujours proposées et ne se coupent pas. Ce mode s’ajoute à l’encaissement de la caisse. Allumé pour les magasins existants, éteint pour un nouveau magasin. Coupé, le bouton disparaît de l’encaissement au prochain chargement ; les ventes passées ne changent pas.' },
      { key:'payCheque', label:'Paiement · Chèque', group:'pay', hint:'Allumé pour les magasins existants, éteint pour un nouveau magasin. Coupé, « Chèque » disparaît de l’encaissement et de l’avance.' },
      { key:'payLivraison', label:'Paiement · Livraison (à recevoir du transporteur)', group:'pay', hint:'Allumé pour les magasins existants, éteint pour un nouveau magasin. Coupé, la vente à livrer disparaît de l’encaissement ; les livraisons déjà enregistrées restent dans Livraisons.' },
      { key:'retailAvance', label:'Avance (la cliente verse une partie, la pièce est gardée)', group:'pay',
        hint:'Allumé par défaut. À l’encaissement, la caissière peut prendre une partie du prix et garder la pièce au nom de la cliente jusqu’à une date (Reçu · Validité des bons, au tableau de bord). Passée cette date, l’Inventaire de la caisse propose « Avances expirées » : chaque pièce est scannée pour revenir en stock, et l’argent versé devient un avoir sur la fiche de la cliente. Coupé, le bouton d’avance disparaît de la caisse ; les avances déjà ouvertes restent dans Acomptes.' },
      { key:'retailCredit', label:'Crédit client (tout le ticket sur le compte)', off:true, onFor:['maison', 'epicerie'], group:'pay',
        hint:'Éteint par défaut en boutique, allumé par défaut en maison. À l’encaissement, « Compte client » met le ticket entier sur la fiche de la cliente, sans rien encaisser ; elle règle plus tard depuis Acomptes, et l’argent compte le jour où il est reçu. Avance et crédit peuvent être allumés ensemble.' },
      { key:'sellerCommissions', label:'Commissions vendeurs', off:true,
        hint:'Éteint par défaut. Le propriétaire saisit un taux de commission sur la fiche Équipe de chaque vendeur ; la clôture de la caisse montre les ventes et la commission de chacun (caisse en design 2027 seulement), et Équipe ajoute un onglet « Commissions », avec le classement « Meilleurs vendeurs » sur l’accueil (tableau de bord en design 2027 seulement). Chaque vente est attribuée à qui a saisi son code sur la caisse. Éteint après usage : rien n’est effacé.' },
      { key:'sellerPicker', label:'Vendeur choisi à l’encaissement', off:true,
        hint:'Éteint par défaut, et sans effet tant que « Commissions vendeurs » est éteint. Pour un magasin où une seule caissière encaisse pour plusieurs vendeurs : à l’encaissement, elle touche le nom du vendeur (les fiches Équipe qui ont un taux de commission). La vente lui est attribuée, et une vente sans vendeur choisi reste « sans vendeur », jamais créditée à la caissière. Caisse en design 2027 seulement.' },
      { key:'depotvente', label:'Catégories A / B', off:true,
        hint:'Fait choisir une catégorie à chaque article : A pour la marchandise du magasin, B pour le dépôt-vente. Le client ne voit que les lettres.' },
      { key:'caisseInventoryAdmin', label:'Gestion complète de l’inventaire sur la caisse', off:true, onFor:['epicerie'],
        hint:'Autorise l’équipe à créer, modifier et supprimer produits, catégories, variantes, codes-barres, coûts et quantités directement sur la caisse Maison ou Boutique.' },
      { key:'smartInventory', label:'Inventaire intelligent', off:true,
        hint:'Éteint par défaut. Sur la caisse boutique, la fiche « Nouveau produit » commence par la catégorie, propose une sous-catégorie facultative (créée sur place), puis pose dans le nom la référence suivante de la catégorie : Jeans donne JEN0153 si JEN0152 est la plus haute. Jamais un numéro déjà pris, archives comprises. La référence reste modifiable. Éteint, la fiche redevient celle d’avant ; les sous-catégories créées restent.' },
      { key:'boutiqueSizeColors', label:'Tailles et couleurs rapides', off:true,
        hint:'Éteint par défaut. À la réception d’un article, répartit le carton sur les tailles en un geste (« S-XL 5 M3 »), et ouvre une colonne par couleur (« noir S-XL 4 bleu M3 ») : chaque taille de chaque couleur reçoit son code-barres. Éteint, l’écran des tailles reste celui d’avant.' },
      { key:'expenses', label:'Dépenses (registre du propriétaire)',
        hint:'Allumé par défaut (ouvert à tous, 30 nov. 2026). « Dépenses » dans le tableau de bord du propriétaire : l’argent entré, l’argent sorti (dépenses saisies, tickets scannés et retraits de la caisse classés automatiquement) et ce qui reste ce mois-ci. Réservé au propriétaire : ni la caisse ni les employés ne le voient. Coupé, l’entrée disparaît du tableau de bord : rien n’est effacé.' },
      { key:'sharedCatalog', label:'Catalogue partagé entre boutiques', off:true,
        hint:'Éteint par défaut. À allumer sur CHAQUE boutique du même compte qui vend les mêmes articles (Santos Rabat et Casablanca) : articles, tailles, prix et codes-barres deviennent communs, le stock reste celui de chaque boutique. Une nouvelle boutique reçoit les articles à zéro pièce. Éteint, chaque boutique garde ce qu’elle a, rien n’est effacé.' },
      { key:'caisseInventoryValue', label:'Afficher la valeur du stock sur la caisse',
        hint:'Allumé par défaut. À couper pour masquer le montant total investi dans le stock sur les caisses Maison et Boutique. Les quantités restent visibles.' }, { key:'giftReceipt', label:'Ticket cadeau (sans les prix)', off:true, hint:'Éteint par défaut. À l’encaissement des caisses boutique et maison, la pastille « Ticket cadeau » sort, juste après le reçu, un second ticket sans aucun prix ni paiement, avec un petit mot pour la personne qui reçoit le cadeau. Il s’imprime aussi depuis Réimprimer, sur la fiche du ticket. Design 2027 et classique. Éteint, la pastille et le bouton disparaissent.' },
    ],
  };
  // Caisse · Modes de service (bandeau supérieur)
  var CAISSE_MODES = [
    { key:'salle',         label:'Mode Salle (service à table)',
      hint:'Onglet Salle sur la caisse tactile. Coupé, la caisse masque le plan de salle et bascule vers la vente à emporter ou le comptoir direct.' },
    { key:'vrap',          label:'Mode À emporter',
      hint:'Onglet À emporter sur la caisse tactile pour la gestion des commandes à emporter et retraits comptoir.' },
    { key:'waitlist',      label:'Mode File d’attente',
      hint:'Onglet Attente sur la caisse pour enregistrer et appeler les clients en file d’attente de table.' },
  ];

  // Caisse · Actions rapides & tiroir (bandeau latéral)
  var CAISSE_ACTIONS = [
    { key:'remboursement', label:'Bouton Remboursement',
      hint:'Bouton Remboursement sur le bandeau latéral de la caisse tactile pour restituer une vente passée.' },
    { key:'cashMove',      label:'Bouton Mouvement caisse',
      hint:'Bouton Mouvement de caisse (entrées et sorties d’espèces manuelles) sur le bandeau latéral.' },
    { key:'passation',     label:'Bouton Passation caisse',
      hint:'Bouton Passation de caisse (clôture de shift et passation de relais) sur le bandeau latéral.' },
    { key:'openDrawer',    label:'Bouton Ouvrir le tiroir',
      hint:'Bouton d’ouverture manuelle du tiroir-caisse sans vente.' },
  ];

  var ADDON_MODULES = [
    { key:'orderpro', label:'Order Pro', off:true,
      hint:'Commande depuis le téléphone du client (tag NFC) · carte + stock en ligne.' },
    { key:'commerce', label:'Boutique en ligne', off:true,
      hint:'Commandes à livrer de la boutique en ligne Kiwi Commerce, confirmées depuis le tableau de bord.' },
  ];
  // Grouped so a 15-row list still reads: what everyone gets, what this trade
  // gets, what costs extra.
  function modulesForType(typeId){
    var meta = typeMeta(typeId);
    var base = (meta && meta.base) || 'restaurant';
    return [
      { title:'Modules communs (Tableau de bord)', items:CORE_MODULES },
      { title:(VERTICAL_TITLES[base] || VERTICAL_TITLES.restaurant) + ' (Métier)',
        items:(VERTICAL_MODULES[base] || VERTICAL_MODULES.restaurant) },
      { title:'Caisse · Modes de service', items:CAISSE_MODES },
      { title:'Caisse · Actions rapides & Tiroir', items:CAISSE_ACTIONS },
      { title:'Caisse · Moyens de paiement (espèces et carte toujours)', items:(OPTIN_MODULES[base] || []).filter(function(m){ return m.group === 'pay'; }) },   // bande vide ⇒ non affichée (renderFeatures saute les groupes sans item)
      { title:'Options à la demande', items:(OPTIN_MODULES[base] || []).filter(function(m){ return m.group !== 'pay'; }) },
      { title:'Options payantes (Add-ons)', items:ADDON_MODULES }
    ];
  }

  // ── store: the local demo environment (seed, plan prices, demo sales). The live
  // switches, LIVE and BACKEND_DOWN, and the real /api/admin store stay in console.js.
  var MOCK_ALLOWED = location.protocol === 'file:' ||
    location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  // Versioned: the seed is cached in localStorage, so an operator who has opened
  // the console before keeps the OLD roster for good and never sees a change to
  // the demo data. Bump the suffix whenever seedMock() changes.
  var MOCK_KEY = 'kiwiAdminMock3';
  try { localStorage.removeItem('kiwiAdminMock'); localStorage.removeItem('kiwiAdminMock2'); } catch(_){}

  function seedMock(){
    var now = Date.now();
    return {
      clients: [
        { merchant:'cafe-atlas', business:'Café Atlas', email:'contact@cafeatlas.ma', name:'Yassine', plan:'pro', city:'Casablanca', today_amount:4820, today_count:63, last_ts:now-1000*60*4, demo:true },
        { merchant:'snack-medina', business:'Snack Medina', email:'medina@snack.ma', name:'Karim', plan:'basic', type:'fastfood', city:'Fès', today_amount:1240, today_count:22, last_ts:now-1000*60*38, owner:'medina@snack.ma', owner_name:'Karim', primary:true },
        // Ultimate : sur devis, donc sans tarif public — le montant convenu est
        // saisi à la main. C'est le cas pour lequel merchant_config.mrr existe.
        { merchant:'riad-noor', business:'Riad Noor', email:'noor@riad.ma', name:'Salma', plan:'ultimate', type:'hotel', city:'Marrakech', mrr:2600, today_amount:9630, today_count:12, last_ts:now-1000*60*2, owner:'noor@riad.ma', owner_name:'Salma', primary:true },
        // Volontairement SANS ville : la vue d'ensemble doit compter les non
        // situés à part et le dire, plutôt que de bâtir un classement sur un
        // parc incomplet en le présentant comme complet.
        { merchant:'boulangerie-zitoun', business:'Boulangerie Zitoun', email:'zitoun@pain.ma', name:'Omar', plan:'basic', type:'bakery', today_amount:2075, today_count:88, last_ts:now-1000*60*71, owner:'zitoun@pain.ma', owner_name:'Omar', primary:true },
        // One client, two trades — the case the grouping exists for.
        { merchant:'boutique-sport', business:'Boutique Sport', email:'h.alaoui@sport.ma', name:'Hicham', plan:'pro', type:'boutique', city:'Casablanca', today_amount:3410, today_count:17, last_ts:now-1000*60*9, owner:'h.alaoui@sport.ma', owner_name:'Hicham Alaoui', primary:true },
        { merchant:'cafe-nord', business:'Café Nord', email:'h.alaoui@sport.ma', name:'Hicham', plan:'pro', type:'cafe', city:'Rabat', today_amount:860, today_count:31, last_ts:now-1000*60*23, owner:'h.alaoui@sport.ma', owner_name:'Hicham Alaoui', primary:false },
      ],
      pins: {
        'cafe-atlas': [ { id:'m1', pin:'0000', name:'Plongeur', role:'plongeur' }, { id:'m2', pin:'1234', name:'Yassine', role:'serveur' } ],
        'snack-medina': [ { id:'m3', pin:'0000', name:'Aide', role:'plongeur' } ],
      },
      features: {
        'snack-medina': { stock:false, reservations:false, kds:false, tables:false, payroll:false },
        'riad-noor': { depenses:false },
      },
      operators: [ { id:'o1', label:'Badr (démo)', created_ts:now-1000*60*60*24*30 } ],
    };
  }
  function mock(){
    try { var m = JSON.parse(localStorage.getItem(MOCK_KEY)); if (m && m.clients) return m; } catch(_){}
    var s = seedMock(); try { localStorage.setItem(MOCK_KEY, JSON.stringify(s)); } catch(_){}
    return s;
  }
  function saveMock(m){ try { localStorage.setItem(MOCK_KEY, JSON.stringify(m)); } catch(_){} }

  /* ── La vue d'ensemble, en mode démo ───────────────────────────────────────
     Recalculée depuis le roster de démonstration par les MÊMES règles que
     functions/api/admin/overview.js : les démos ne comptent pas, un montant
     convenu l'emporte sur le tarif du palier, un palier sans tarif ni montant
     sort en « non tarifé », une ville manquante est comptée à part. Une démo
     qui appliquerait d'autres règles que la production ne prouverait rien de
     la production — c'est précisément là qu'on exerce les parcours.

     L'historique, lui, n'existe pas dans le roster de démo : il est dérivé du
     chiffre du jour par une variation DÉTERMINISTE (empreinte du slug + du
     rang du jour) plutôt que par Math.random(), pour que la courbe soit la
     même à chaque rendu. Une courbe qui bouge à chaque clic se lit comme une
     donnée vivante alors qu'elle ne l'est pas. */
  var TIER_PRICE = { basic:150, plus:300, pro:399, ultra:1499 };
  var ANNUAL_PRICE = { basic:99, plus:249, pro:349 };
  var TIER_ORDER = ['basic','plus','pro','ultra','ultimate'];
  /* Le montant convenu s'entend dans la périodicité de facturation : un client
     annuel à 2 500 paie 2 500 MAD par an, pas par mois. Tout ce qui se lit
     « par mois » (MRR, contributions) le ramène au mois, comme le serveur. */
  function agreedMonthly(amount, cycle){ return cycle === 'annual' ? Math.round(amount / 12 * 100) / 100 : amount; }
  function agreedUnit(cycle){ return cycle === 'annual' ? ' MAD/an' : ' MAD/mois'; }
  function hash32(s){
    var h = 2166136261;
    for (var i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h;
  }
  function mockOverview(){
    var m = mock(), now = Date.now(), DAY = 86400000;
    var rows = m.clients || [];
    var real = rows.filter(function(c){ return !isDemoClient(c); });
    var demos = rows.filter(isDemoClient);

    var series = [], d30 = 0, count30 = 0, all = 0;
    for (var i = 29; i >= 0; i--){
      var day = 0;
      real.forEach(function(c){
        var f = 0.55 + (hash32(c.merchant + ':' + i) % 1000) / 1000 * 0.9;
        day += Math.round((c.today_amount || 0) * f);
      });
      series.push({ d: new Date(now - i * DAY).toISOString().slice(0,10), amount: day });
      d30 += day;
    }
    real.forEach(function(c){
      count30 += Math.round((c.today_count || 0) * 27);
      all += Math.round((c.today_amount || 0) * (90 + (hash32(c.merchant) % 120)));
    });
    var today = real.reduce(function(s,c){ return s + (c.today_amount||0); }, 0);
    var d7 = series.slice(-7).reduce(function(s,p){ return s + p.amount; }, 0);

    /* Les paliers et le MRR, règle pour règle avec le serveur. */
    var tiers = {}, mrr = { total:0, custom:0, customStores:0, untariffed:0, suspended:0, suspendedAmount:0 };
    real.forEach(function(c){
      var plan = (c.plan || '').toLowerCase();
      var listed = TIER_PRICE[plan] || null;
      var agreed = (c.mrr != null && +c.mrr > 0) ? agreedMonthly(+c.mrr, c.billing_cycle) : null;
      var priced = c.billing_cycle === 'annual' && ANNUAL_PRICE[plan] ? ANNUAL_PRICE[plan] : listed;
      var amount = agreed != null ? agreed : priced;
      var key = plan || '·';
      var t = tiers[key] || (tiers[key] = { plan:key, stores:0, amount:0, unit:listed, untariffed:0, suspended:0 });
      t.stores++;
      if (c.status === 'suspended' || c.store_status === 'suspended'){
        mrr.suspended++; t.suspended++; if (amount) mrr.suspendedAmount += amount; return;
      }
      if (amount == null){ mrr.untariffed++; t.untariffed++; return; }
      mrr.total += amount; t.amount += amount;
      if (agreed != null){ mrr.custom += agreed; mrr.customStores++; }
    });
    var tierList = Object.keys(tiers).map(function(k){ return tiers[k]; }).sort(function(a,b){
      return (TIER_ORDER.indexOf(a.plan) + 1 || 99) - (TIER_ORDER.indexOf(b.plan) + 1 || 99); });

    /* Les villes, et ce qui n'en a pas. */
    var cityMap = {}, untagged = 0, owners = {};
    real.forEach(function(c){
      owners[c.owner || c.email || c.merchant] = 1;
      var raw = (c.city || '').trim();
      if (!raw){ untagged++; return; }
      var k = raw.toLowerCase();
      var e = cityMap[k] || (cityMap[k] = { city:raw, stores:0, clients:{}, gmv30:0 });
      e.stores++; e.clients[c.owner || c.email || c.merchant] = 1;
      e.gmv30 += Math.round((c.today_amount || 0) * 27);
    });
    var cities = Object.keys(cityMap).map(function(k){
      var e = cityMap[k];
      return { city:e.city, stores:e.stores, clients:Object.keys(e.clients).length, gmv30:e.gmv30 };
    }).sort(function(a,b){ return b.stores - a.stores || b.gmv30 - a.gmv30; });

    var top = real.map(function(c){
      return { merchant:c.merchant, name:c.business || c.merchant, city:c.city || '',
               plan:c.plan || '', gmv30:Math.round((c.today_amount||0) * 27) };
    }).sort(function(a,b){ return b.gmv30 - a.gmv30; }).slice(0,5);

    return {
      now: now, dayStart: new Date(now).setHours(0,0,0,0),
      columns: { city:true, mrr:true }, voidAware: true,
      clients: { accounts:Object.keys(owners).length, active:Object.keys(owners).length, suspended:0,
                 stores:real.length, suspendedStores:mrr.suspended, new30:1,
                 demo:demos.length, demoGmv30:0 },
      gmv: { today:today, d7:d7, d30:d30, all:all, count30:count30, countAll:count30 * 12,
             basket30: count30 ? Math.round(d30 / count30) : 0,
             activeToday: real.filter(function(c){ return (c.today_amount||0) > 0; }).length,
             silent7: 0 },
      series: series,
      mrr: Object.assign(mrr, { tiers:tierList, prices:TIER_PRICE, annualPrices:ANNUAL_PRICE }),
      cities: cities, untagged: untagged, top: top,
    };
  }

  /* ── Les ventes, en mode démo ──────────────────────────────────────────────
     Le panneau doit se comporter EXACTEMENT comme en production quand la console
     est ouverte sans backend : c'est là qu'on exerce les parcours qui font peur
     (journée clôturée, retour, remise dans les livres) sans toucher aux livres
     d'un vrai commerçant. Les cas difficiles sont donc semés à dessein. */
  var MOCK_REASONS = {
    onboarding:'Test d’onboarding', imprimante:'Test d’imprimante',
    formation:'Transaction de formation', doublon:'Transaction en double',
    installation:'Vérification d’installation', autre:'Autre',
  };
  function seedSales(merchant){
    var now = Date.now(), H = 3600000, D = 86400000;
    return [
      { id:'s-'+merchant+'-1', cursor:101, amount:1, method:'cash', label:'Test', ref:'T-001-A7', ts:now-2*H,
        lines:[{ name:'Test imprimante', qty:1, total:1 }] },
      { id:'s-'+merchant+'-2', cursor:102, amount:640, method:'card', label:'Caftan +2 art.', ref:'T-014-A7', ts:now-4*H,
        lines:[{ name:'Caftan coton', qty:1, total:520, cat:'Prêt-à-porter' }, { name:'Ceinture brodée', qty:2, total:120, cat:'Accessoires' }] },
      { id:'s-'+merchant+'-3', cursor:103, amount:85, method:'cash', label:'Formation caisse', ref:'T-002-A7', ts:now-1*D },
      { id:'s-'+merchant+'-4', cursor:104, amount:230, method:'card', label:'Retour · avoir AV-2031', ref:'T-031-A7', ts:now-1*D-2*H },
      { id:'s-'+merchant+'-5', cursor:105, amount:410, method:'tap', label:'Table 4', ref:'T-044-A7', ts:now-3*D },
    ];
  }
  function mockSales(merchant, f){
    var m = mock(); m.sales = m.sales || {};
    if (!m.sales[merchant]){ m.sales[merchant] = seedSales(merchant); saveMock(m); }
    var rows = m.sales[merchant].slice();
    f = f || {};
    if (f.state === 'live') rows = rows.filter(function(s){ return !s.void_ts; });
    else if (f.state === 'voided') rows = rows.filter(function(s){ return !!s.void_ts; });
    if (f.q){ var q = String(f.q).toLowerCase();
      rows = rows.filter(function(s){ return ((s.label||'')+' '+(s.ref||'')+' '+s.id).toLowerCase().indexOf(q) >= 0; }); }
    if (f.from) rows = rows.filter(function(s){ return s.ts >= +f.from; });
    if (f.to) rows = rows.filter(function(s){ return s.ts <= +f.to; });
    if (f.min) rows = rows.filter(function(s){ return s.amount >= +f.min; });
    if (f.max) rows = rows.filter(function(s){ return s.amount <= +f.max; });
    if (f.method) rows = rows.filter(function(s){ return s.method === f.method; });
    rows.forEach(function(s){ s.returnish = /retour|avoir|remb/i.test((s.label||'') + ' ' + (s.ref||'')); });
    return rows.sort(function(a,b){ return b.ts - a.ts; });
  }
  function mockImpact(merchant, ids){
    var rows = mockSales(merchant, { state:'all' }).filter(function(s){ return ids.indexOf(s.id) >= 0; });
    var amount = 0, methods = {}, stock = [], warnings = [], blockers = [];
    var dayOld = Date.now() - 86400000;
    rows.forEach(function(s){
      amount += s.amount; methods[s.method] = (methods[s.method]||0) + s.amount;
      (s.lines||[]).forEach(function(l){ stock.push({ name:l.name, qty:l.qty, cat:l.cat||'', sale:s.id }); });
      if (s.returnish) warnings.push({ code:'return', sale:s.id,
        label:'Le libellé de cette vente évoque un retour ou un avoir. Sortir un remboursement des livres REMONTE le chiffre d’affaires au lieu de le baisser · vérifiez le ticket avant.' });
      if (s.ts < dayOld) blockers.push({ code:'day-closed', sale:s.id,
        label:'Journée du ' + new Date(s.ts).toISOString().slice(0,10) + ' déjà clôturée. Le Z de cette journée est un instantané : il gardera ses chiffres tant qu’il n’est pas rouvert et re-clôturé.' });
    });
    return { merchant:merchant, sales:rows,
             totals:{ amount:amount, count:rows.length, basket:rows.length ? Math.round(amount/rows.length) : 0 },
             methods:methods, stock:stock,
             loyalty: stock.length ? { clients:42, amount:amount } : null,
             days:[], dayBookKnown:true, warnings:warnings, blockers:blockers,
             manual:(stock.length ? ['stock'] : []).concat(stock.length ? ['loyalty'] : []) };
  }

  // A client is a demo unless it came from a real signup. The server tags rows
  // with `demo`; if that field is ever absent we fall back to "no contact email
  // ⇒ demo", since the roster only ever fills email from the accounts table.
  function isDemoClient(c){ return (c.demo != null) ? !!c.demo : !c.email; }

  window.KiwiAdminConsoleKit = {
    h: h, clear: clear, notify: notify, modal: modal, refused: refused, fmt: fmt, ago: ago,
    TYPES: TYPES, typeLabel: typeLabel, rolesForType: rolesForType, roleLabel: roleLabel,
    CORE_MODULES: CORE_MODULES, VERTICAL_MODULES: VERTICAL_MODULES, OPTIN_MODULES: OPTIN_MODULES,
    CAISSE_MODES: CAISSE_MODES, CAISSE_ACTIONS: CAISSE_ACTIONS, ADDON_MODULES: ADDON_MODULES,
    modulesForType: modulesForType, MOCK_ALLOWED: MOCK_ALLOWED, mock: mock, saveMock: saveMock,
    TIER_PRICE: TIER_PRICE, ANNUAL_PRICE: ANNUAL_PRICE, agreedMonthly: agreedMonthly,
    agreedUnit: agreedUnit, mockOverview: mockOverview, MOCK_REASONS: MOCK_REASONS,
    mockSales: mockSales, mockImpact: mockImpact, isDemoClient: isDemoClient
  };
})();
