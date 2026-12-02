(function(){
  'use strict';
  var WA='https://wa.me/212624495159?text='+encodeURIComponent('Bonjour Kiwi, je souhaite activer mon abonnement pour mon établissement.');
  var params;try{params=new URLSearchParams(location.search);}catch(_){params=new URLSearchParams();}
  var wantsOperator=params.get('op')==='1';
  var wantsPrivacy=wantsOperator&&params.get('privacy')==='1';
  /* Query flags select a mode; they never authorize it. Identity is settled by
     /api/me and only its signed operator answer may lift the subscription gate. */
  var operator=false,privacy=false,privacyInstalled=false;
  var pending=false, trialEnded=false, modal=null, pill=null, pillTimer=null;
  var PAYWALL_COOLDOWN_MS=10*60*1000;
  var PAYWALL_COOLDOWN_KEY='kiwi:entitlement:next-prompt-at:v1';
  /* ── ON NE DEMANDE PAS L'ADDITION PENDANT QU'IL MONTE SA CARTE ────────────
   * Le panneau d'activation s'ouvrait dès la première visite d'un compte en
   * attente. Or les premiers gestes d'un commerçant sont précisément ceux que
   * la garde retient — « ajouter », « créer », « enregistrer » : il arrivait,
   * essayait de saisir sa carte, et se faisait arrêter à chaque champ par un
   * écran qui lui parlait d'abonnement. Une porte fermée avant qu'il ait pu
   * poser ses affaires.
   *
   * `onboarded` ne s'invente pas ici : c'est le verdict que /api/me rend déjà
   * pour l'assistant d'installation (assets/onboarding.js), et que ce script
   * reçoit DÉJÀ dans confirmIdentity — la même réponse, lue une fois de plus.
   * Le serveur y regarde un établissement, un code d'équipe, une vente. En
   * écrire un second, ailleurs, aurait donné deux vérités sur la même question
   * et un jour deux réponses. Tant qu'il est faux, on le laisse installer sa
   * maison en paix — seuls les gestes d'argent restent retenus.
   *
   * Par défaut VRAI : un serveur plus ancien, qui ne connaît pas ce champ, se
   * comporte exactement comme avant. Une nouveauté ne doit jamais ouvrir une
   * porte payante par le simple fait d'être absente. */
  var onboarded=true;
  /* Les deux réponses n'arrivent pas dans un ordre garanti. Si /api/config
     répond en premier, `onboarded` vaut encore sa valeur par défaut et la
     pastille s'affichait une fraction de seconde avant que /api/me ne la
     retire : un clignotement « Activer Kiwi » à chaque chargement, pendant
     l'installation, c'est-à-dire exactement au moment qu'on voulait laisser
     tranquille. On attend donc que l'identité ait tranché. */
  var identitySettled=false;
  /* ── UN CLIENT QUI OUVRE UN DEUXIÈME ÉTABLISSEMENT ─────────────────────────
   * `onboarded` est un verdict de COMPTE : un propriétaire qui vend déjà dans
   * une boutique l'a, à vie. Sa deuxième boutique, créée « en attente », passait
   * donc directement en mode verrouillé : chaque frappe dans « Nouveau produit »
   * ouvrait ce panneau, rien ne pouvait se préparer, alors que le panneau même
   * promet « tout ce que vous avez saisi demeure » (Santos Store Casablanca,
   * 2026-11-19). Ce compte est déjà client : son magasin en attente s'installe
   * comme pendant une première installation (seuls les gestes d'argent restent
   * retenus), et la pastille dit ce qui se passe au lieu de vendre Kiwi à
   * quelqu'un qui l'utilise déjà. Absent d'un ancien serveur ⇒ faux ⇒ rien ne
   * change. */
  var hasActiveStore=false;
  function locked(){return onboarded&&!hasActiveStore;}
  function setupMode(){return pending&&!operator&&!locked();}
  var nativeFetch=window.fetch&&window.fetch.bind(window);

  function node(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  /* La ligne qui explique un geste retenu parle la langue de l'écran. */
  function L(fr,en,ar){var l=String(document.documentElement.getAttribute('lang')||'fr').slice(0,2);return l==='ar'?ar:l==='en'?en:fr;}
  function langNow(){return L('fr','en','ar');}
  /* Le message pré-rempli part dans la langue du commerçant : un compte
     anglais ou arabe envoyait une phrase française qu'il n'avait pas écrite. */
  function waLink(){return WA.split('?')[0]+'?text='+encodeURIComponent(L('Bonjour Kiwi, je souhaite activer mon abonnement pour mon établissement.','Hello Kiwi, I would like to activate the subscription for my business.','مرحبًا كيوي، أودّ تفعيل اشتراك مؤسستي.'));}
  function pillText(){return L('Prêt à ouvrir · en parler à Kiwi','Ready to open · talk to Kiwi','جاهز للافتتاح · تحدّث مع كيوي');}
  /* UNE ligne à la fois. Un champ retenu reçoit une frappe par touche, un
     bouton se reclique : empiler une bulle par geste couvrait l'écran de
     la même phrase. La ligne est rafraîchie, pas dupliquée. */
  var heldEl=null,heldTimer=null;
  function hideHeld(){clearTimeout(heldTimer);heldTimer=null;if(heldEl){heldEl.remove();heldEl=null;}}
  function heldLine(msg,reopen){
    if(!heldEl||!heldEl.isConnected){heldEl=node('div','kiwi-privacy-toast kiwi-held-toast');heldEl.setAttribute('role','status');document.body.append(heldEl);}
    heldEl.textContent='';heldEl.append(node('span','',msg));
    if(reopen){var b=node('button','',L('Voir l\u2019activation','See activation','\u0639\u0631\u0636 \u0627\u0644\u062a\u0641\u0639\u064a\u0644'));b.type='button';b.onclick=function(){try{window.localStorage.removeItem(PAYWALL_COOLDOWN_KEY);}catch(_){}clearPillTimer();hideHeld();showPaywall();};heldEl.append(b);}
    clearTimeout(heldTimer);heldTimer=setTimeout(hideHeld,4200);
  }
  /* Un geste de la main, pas une synchronisation de fond. Une écriture
     refusée au réseau n'explique quelque chose que si elle suit un geste
     de près : la carte qui se resynchronise au chargement ouvrait le grand
     panneau par-dessus l'écran de verrouillage, sans que personne ait rien
     touché. */
  var lastGestureAt=0;
  /* Taper son code sur l'écran de verrouillage n'est pas un geste payant :
     la synchronisation qui suit l'ouverture ouvrait le panneau. */
  function markGesture(e){var t=e&&e.target;if(t&&t.closest&&t.closest('[data-kiwi-lock]'))return;lastGestureAt=Date.now();}
  function byHand(){return Date.now()-lastGestureAt<1200;}
  /* ── LE PANNEAU D'ACTIVATION ───────────────────────────────────────────────
   * Il s'ouvre quand un compte encore en attente touche une action payante, et
   * il doit se REFERMER : « Continuer à explorer » est la moitié utile de
   * l'écran, celle qui rend le tableau de bord visitable en attendant.
   *
   * Il ne se refermait pas. `modal.hidden = true` posait bien l'attribut, mais
   * la règle `.kiwi-entitlement-layer{display:grid}` d'entitlements.css bat le
   * `[hidden]{display:none}` de la feuille du navigateur : le panneau restait
   * peint, par-dessus tout, et le bouton semblait mort. Rien en console, rien
   * dans le réseau — le clic partait, il n'avait simplement aucun effet visible.
   * On ferme donc par CLASSE (`.is-off`, écrite dans notre propre feuille, donc
   * de force égale et déclarée après), et l'attribut reste pour l'accessibilité.
   *
   * Trois sorties plutôt qu'une, parce qu'un panneau dont on doute qu'il se
   * ferme est un panneau qu'on essaie de fermer par tous les moyens : la croix,
   * la touche Échap, le fond. */
  var lastFocus=null;
  function clearPillTimer(){if(pillTimer){clearTimeout(pillTimer);pillTimer=null;}}
  function paywallCooldownRemaining(){
    try{
      var until=Number(window.localStorage.getItem(PAYWALL_COOLDOWN_KEY)||0),remaining=until-Date.now();
      if(remaining>0)return remaining;
      if(until)window.localStorage.removeItem(PAYWALL_COOLDOWN_KEY);
    }catch(_){}
    return 0;
  }
  function schedulePillAfterCooldown(){
    clearPillTimer();
    var remaining=paywallCooldownRemaining();
    if(remaining>0)pillTimer=setTimeout(function(){pillTimer=null;refreshPill();},remaining+50);
  }
  function snoozePaywall(){
    try{window.localStorage.setItem(PAYWALL_COOLDOWN_KEY,String(Date.now()+PAYWALL_COOLDOWN_MS));}catch(_){}
    if(pill){pill.remove();pill=null;}
    schedulePillAfterCooldown();
  }
  function paywallCoolingDown(){return paywallCooldownRemaining()>0;}
  function closePaywall(snooze){
    if(!modal)return;
    if(snooze!==false)snoozePaywall();
    modal.classList.add('is-off');modal.hidden=true;
    document.documentElement.classList.remove('kiwi-entitlement-open');
    try{if(lastFocus&&lastFocus.focus)lastFocus.focus();else if(pill)pill.focus();}catch(_){}
  }
  function openPaywall(){
    modal.classList.remove('is-off');modal.hidden=false;
    document.documentElement.classList.add('kiwi-entitlement-open');
  }
  function showPaywall(){
    if(operator||!pending||!onboarded||hasActiveStore)return true;
    /* Un refus reste un refus, mais le grand panneau n'a aucune raison de
       recouvrir l'écran à chaque geste. Une sortie le met en veille dix
       minutes, même après une navigation ou un rechargement. La petite
       pastille reste disponible pour le rouvrir volontairement. */
    /* En veille, le panneau ne revient pas : c'est sa raison d'être. Mais le
       geste retenu ne reste pas muet pour autant. Dix minutes de boutons
       qui ne répondent rien, c'était dix minutes de panne apparente. */
    if(paywallCoolingDown()){heldLine(L('Cette action s\u2019ouvre \u00e0 l\u2019activation de votre \u00e9tablissement.','This action opens once your business is activated.','\u064a\u064f\u062a\u0627\u062d \u0647\u0630\u0627 \u0627\u0644\u0625\u062c\u0631\u0627\u0621 \u0628\u0639\u062f \u062a\u0641\u0639\u064a\u0644 \u0645\u0624\u0633\u0633\u062a\u0643.'),true);return false;}
    try{lastFocus=document.activeElement;}catch(_){lastFocus=null;}
    /* Construit une fois et gardé : il est reconstruit si la langue a changé
       depuis, sinon il reparlerait la langue de sa première ouverture. */
    if(modal&&modal.getAttribute('data-lang')!==langNow()){modal.remove();modal=null;}
    if(modal){openPaywall();focusFirst();return false;}
    modal=node('div','kiwi-entitlement-layer');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('data-lang',langNow());modal.setAttribute('aria-label',L('Ouvrir votre établissement avec Kiwi','Open your business with Kiwi','افتح مؤسستك مع كيوي'));
    var card=node('section','kiwi-entitlement-card');card.tabIndex=-1;var head=node('div','kiwi-entitlement-head'),kick=node('div','kiwi-entitlement-kicker');kick.append(node('span'),document.createTextNode(' '+L('Prêt à ouvrir','Ready to open','جاهز للافتتاح')));
    /* La croix : une sortie visible, avant même de lire les boutons du bas. */
    var x=node('button','kiwi-entitlement-x');x.type='button';x.setAttribute('aria-label',L('Fermer et continuer à regarder','Close and keep looking','أغلق وتابع التصفّح'));x.textContent='\u00d7';x.onclick=function(){closePaywall();};
    /* Ce panneau ne s'ouvre plus qu'une fois l'installation terminée : il peut
       donc parler d'un travail FAIT plutôt que d'un accès manquant. La première
       phrase reconnaît ce que le commerçant vient de monter ; le reste dit la
       suite sans jamais prononcer « payez ». */
    head.append(kick,trialEnded?node('h2','',L('Votre essai est terminé.','Your trial is over.','انتهت تجربتك.')):node('h2','',L('Tout est en place.','Everything is in place.','كل شيء جاهز.')),trialEnded?node('p','',L('Votre tableau de bord est en lecture seule : vous voyez tout, vous ne modifiez plus rien. Votre caisse, elle, continue d’encaisser. On choisit ensemble la formule qui vous va, et tout se rouvre tel quel.','Your dashboard is read only: you see everything, you change nothing. Your till keeps taking payments. We pick the plan that suits you together, and everything opens again as it was.','لوحتك الآن للقراءة فقط: ترى كل شيء ولا تعدّل شيئًا. أما صندوقك فيواصل التحصيل. نختار معًا الباقة المناسبة لك، فيعود كل شيء كما كان.')):node('p','',L('Vos articles, votre équipe, vos réglages : votre établissement est prêt. On en parle cinq minutes, on choisit ensemble la formule qui correspond à votre maison, et vous travaillez dès aujourd’hui, avec tout ce que vous venez de préparer, tel quel.','Your items, your team, your settings: your business is ready. We talk for five minutes, choose together the plan that fits your business, and you start working today, with everything you just prepared, exactly as it is.','منتجاتك وفريقك وإعداداتك: مؤسستك جاهزة. نتحدث خمس دقائق، ونختار معًا الباقة التي تناسب نشاطك، وتبدأ العمل اليوم بكل ما أعددته، كما هو.')));
    var benefits=node('div','kiwi-entitlement-benefits');
    /* « God Mode » est notre mot d'atelier, pas celui du commerçant : il lisait
       ici le nom d'une console qu'il ne verra jamais. */
    [[L('Votre travail reste','Your work stays','عملك باقٍ'),L('Tout ce que vous avez saisi demeure : rien à ressaisir, rien à réinstaller.','Everything you entered stays: nothing to type again, nothing to reinstall.','كل ما أدخلته يبقى: لا شيء تعيد إدخاله، ولا شيء تعيد تثبيته.')],
     [L('Quelqu’un vous répond','Someone answers','شخص يردّ عليك'),L('Une vraie personne de l’équipe, qui connaît votre métier. Pas un formulaire.','A real person from the team, who knows your trade. Not a form.','شخص حقيقي من الفريق يعرف مهنتك. لا استمارة.')],
     [L('Vous ouvrez le jour même','You open the same day','تفتح في اليوم نفسه'),L('Dès l’accord, votre établissement encaisse. Sans délai et sans technicien.','Once we agree, your business takes payments. No wait and no technician.','بمجرد الاتفاق تبدأ مؤسستك في التحصيل. بلا انتظار وبلا تقني.')]].forEach(function(x2,i){var d=node('div');d.append(node('em','',String(i+1)),node('b','',x2[0]),node('span','',x2[1]));benefits.append(d);});
    var actions=node('div','kiwi-entitlement-actions'),cta=node('a','',L('En parler avec Kiwi','Talk to Kiwi','تحدّث مع كيوي')),later=node('button','',L('Plus tard, je regarde encore','Later, I’m still looking','لاحقًا، ما زلت أتصفّح'));
    cta.href=waLink();cta.target='_blank';cta.rel='noopener';
    cta.onclick=function(){closePaywall();};
    later.type='button';later.className='kiwi-entitlement-later';later.onclick=function(){closePaywall();};
    actions.append(cta,later);
    var foot=node('div','kiwi-entitlement-foot',L('Aucune urgence : tout ce que vous avez préparé vous attend, aussi longtemps qu’il le faudra.','No rush: everything you prepared will wait for you, as long as it takes.','لا عجلة: كل ما أعددته ينتظرك، مهما طال الوقت.'));
    card.append(x,head,benefits,actions,foot);modal.append(card);if(trialEnded){card.setAttribute('data-trial-ended','');try{document.dispatchEvent(new CustomEvent('kiwi-trial-panel',{detail:{card:card}}));}catch(_){}}/* plan-request.js : formule et cycle, demande à la console */
    /* Le fond ferme, la carte non : un clic dans la carte ne doit pas la fermer. */
    modal.addEventListener('mousedown',function(e){if(e.target===modal)closePaywall();});
    modal.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.stopPropagation();closePaywall();return;}
      if(e.key!=='Tab')return;
      /* Piège à focus : sans lui, la tabulation sort du panneau et parcourt un
         tableau de bord que le panneau recouvre — on tabule dans le vide. */
      var f=modal.querySelectorAll('button,a[href]');if(!f.length)return;
      var first=f[0],last=f[f.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    });
    document.body.append(modal);openPaywall();focusFirst();return false;
  }
  /* Le focus va sur la CARTE, pas sur un bouton : posé sur « Continuer à
     explorer », l'anneau de focus faisait de la sortie l'action la plus voyante
     de l'écran ; posé sur WhatsApp, c'était une main sur l'épaule. La carte
     reçoit le focus (tabindex=-1), la lecture d'écran annonce le dialogue, et
     la première tabulation tombe sur la croix. */
  function focusFirst(){try{modal.querySelector('.kiwi-entitlement-card').focus({preventScroll:true});}catch(_){}}
  function showPill(){if(pill||operator||!pending||!locked())return;if(paywallCoolingDown()){schedulePillAfterCooldown();return;}pill=node('button','kiwi-entitlement-pill');pill.type='button';pill.append(node('i'),node('span','',pillText()));pill.onclick=showPaywall;document.body.append(pill);}
  /* Déjà client, magasin en attente : une pastille qui DIT l'état (pas de
     panneau de vente) et qui mène à la personne qui l'active. */
  function pendingStoreText(){return L('En attente d\u2019activation \u00b7 contacter Kiwi','Awaiting activation \u00b7 contact Kiwi','\u0641\u064a \u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u062a\u0641\u0639\u064a\u0644 \u00b7 \u062a\u0648\u0627\u0635\u0644 \u0645\u0639 \u0643\u064a\u0648\u064a');}
  function storeWaLink(){var n='';try{var el=document.querySelector('[data-loc-name]');n=el&&el.textContent.trim()||'';}catch(_){}return WA.split('?')[0]+'?text='+encodeURIComponent(L('Bonjour Kiwi, je viens d\u2019ouvrir un nouvel \u00e9tablissement'+(n?' ('+n+')':'')+' et je souhaite l\u2019activer.','Hello Kiwi, I just opened a new business'+(n?' ('+n+')':'')+' and would like to activate it.','\u0645\u0631\u062d\u0628\u064b\u0627 \u0643\u064a\u0648\u064a\u060c \u0641\u062a\u062d\u062a \u0645\u0624\u0633\u0633\u0629 \u062c\u062f\u064a\u062f\u0629'+(n?' ('+n+')':'')+' \u0648\u0623\u0648\u062f\u0651 \u062a\u0641\u0639\u064a\u0644\u0647\u0627.'));}
  function showStorePill(){if(pill||!setupMode()||!hasActiveStore)return;pill=node('a','kiwi-entitlement-pill');pill.href=storeWaLink();pill.target='_blank';pill.rel='noopener';pill.setAttribute('data-store-pending','');pill.append(node('i'),node('span','',pendingStoreText()));document.body.append(pill);}
  function blockedWord(el){
    if(!el)return false;if(el.closest('nav,.sidebar,[role="tablist"],.kiwi-entitlement-layer,.kiwi-entitlement-pill,.kiwi-held-toast'))return false;
    if(el.hasAttribute&&el.hasAttribute('download'))return true;
    return /^(write|money)$/.test(el.getAttribute('data-activation')||'');
  }
  /* Les gestes d'ARGENT : les seuls retenus pendant l'installation. Encaisser,
     rembourser, exporter — tout ce qui engage une recette ou sort des données.
     Ajouter un plat ou nommer une salle n'en fait pas partie. */
  function moneyWord(el){
    if(!el)return false;if(el.closest('nav,.sidebar,[role="tablist"],.kiwi-entitlement-layer,.kiwi-entitlement-pill,.kiwi-held-toast'))return false;
    if(el.hasAttribute&&el.hasAttribute('download'))return true;
    return el.getAttribute('data-activation')==='money';
  }
  /* Un geste retenu doit DIRE pourquoi. Pendant l'installation le panneau
     d'activation ne s'ouvre pas — c'est tout l'objet du changement — donc un
     bouton d'argent cliqué ne produirait rien du tout : ni écran, ni message,
     ni effet. Un bouton mort ressemble à une panne. On explique en une ligne.
     La peau du bandeau est celle du mode confidentialité : même forme, même
     place, et pas une feuille de style de plus pour trois phrases. */
  function installToast(){
    if(hasActiveStore){heldLine(L('Les ventes de cet \u00e9tablissement s\u2019ouvrent \u00e0 son activation. Tout le reste se pr\u00e9pare d\u00e8s maintenant.','Sales at this business open once it is activated. Everything else can be set up now.','\u062a\u064f\u0641\u062a\u062d \u0645\u0628\u064a\u0639\u0627\u062a \u0647\u0630\u0647 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0628\u0639\u062f \u062a\u0641\u0639\u064a\u0644\u0647\u0627. \u0643\u0644 \u0645\u0627 \u0639\u062f\u0627 \u0630\u0644\u0643 \u064a\u064f\u062c\u0647\u0651\u0632 \u0627\u0644\u0622\u0646.'),false);return;}
    heldLine(L('Cette action s\u2019ouvre \u00e0 l\u2019activation. Terminez votre installation, on en parle ensuite.','This action opens once your account is activated. Finish setting up first, we\u2019ll talk after.','\u064a\u064f\u062a\u0627\u062d \u0647\u0630\u0627 \u0627\u0644\u0625\u062c\u0631\u0627\u0621 \u0628\u0639\u062f \u062a\u0641\u0639\u064a\u0644 \u0627\u0644\u062d\u0633\u0627\u0628. \u0623\u0643\u0645\u0644 \u0627\u0644\u0625\u0639\u062f\u0627\u062f \u0623\u0648\u0644\u064b\u0627\u060c \u062b\u0645 \u0646\u062a\u062d\u062f\u062b.'),false);
  }
  /* Une seule question, posée au même endroit par tous les écouteurs. */
  /* L'écran de verrouillage est la porte d'ENTRÉE : on y tape son code, rien
     ne s'y écrit. Sur un compte en attente, toucher une case du code ouvrait
     le panneau d'activation par-dessus le verrou, et « Changer de compte »
     (« Se déconnecter… » contient « connecter ») était retenu : impossible
     de sortir. Se déconnecter n'est jamais un geste payant, où qu'il soit. */
  function lockScreen(el){return !!(el&&el.closest&&el.closest('[data-kiwi-lock]'));}
  function leaving(el){if(!el||!el.getAttribute)return false;var s=((el.getAttribute('data-action')||'')+' '+(el.getAttribute('aria-label')||'')+' '+(el.textContent||'')).toLowerCase();return /\/auth\/logout/.test(el.getAttribute('href')||'')||/(d\u00e9connect|deconnect|logout|log out|sign out|\u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062e\u0631\u0648\u062c)/.test(s);}
  function heldBack(el){
    if(!pending||operator||lockScreen(el)||leaving(el))return false;
    return locked()?blockedWord(el):moneyWord(el);
  }
  function explorationControl(el){
    if(lockScreen(el))return true;
    var s=((el.type||'')+' '+(el.name||'')+' '+(el.id||'')+' '+(el.className||'')+' '+(el.placeholder||'')+' '+(el.getAttribute&&el.getAttribute('aria-label')||'')).toLowerCase();
    return /search|recher|filter|filtr|date|range|period|périod|tri|sort/.test(s)||el.closest('[role="search"],[data-filter]');
  }
  function installSubscription(){
    document.addEventListener('pointerdown',markGesture,true);document.addEventListener('keydown',markGesture,true);
    window.addEventListener('kiwi:langchange',function(){var s=pill&&pill.querySelector('span');if(s)s.textContent=pillText();if(modal&&modal.classList.contains('is-off')){modal.remove();modal=null;}});
    document.addEventListener('click',function(e){var el=e.target&&e.target.closest&&e.target.closest('button,a,[role="button"]');if(heldBack(el)){e.preventDefault();e.stopImmediatePropagation();if(locked())showPaywall();else installToast();}},true);
    /* Saisir, cocher, envoyer un formulaire : c'est l'installation elle-même.
       Tant qu'elle n'est pas finie, on ne s'interpose pas entre le commerçant
       et son clavier. */
    document.addEventListener('beforeinput',function(e){if(!pending||operator||!locked()||explorationControl(e.target))return;e.preventDefault();e.stopImmediatePropagation();showPaywall();},true);
    document.addEventListener('click',function(e){if(!pending||operator||!locked())return;var el=e.target&&e.target.closest&&e.target.closest('input,select,textarea,[contenteditable="true"]');if(el&&!explorationControl(el)){e.preventDefault();e.stopImmediatePropagation();showPaywall();}},true);
    document.addEventListener('submit',function(e){if(!pending||operator||!locked()||lockScreen(e.target))return;var f=e.target;if(f&&/search|filter/i.test(String(f.getAttribute('role')||'')+' '+String(f.className||'')))return;e.preventDefault();e.stopImmediatePropagation();showPaywall();},true);
    if(nativeFetch)window.fetch=function(input,init){var method=String((init&&init.method)||'GET').toUpperCase(),url=String(typeof input==='string'?input:(input&&input.url)||'');if(pending&&!operator&&!/^(GET|HEAD|OPTIONS)$/.test(method)&&!/^\/(?:api\/config|api\/me|auth\/|api\/support)/.test(url)&&(locked()||/^\/(?:api\/sale|api\/payment|api\/refund)/.test(url))){if(byHand()){if(locked())showPaywall();else installToast();}return Promise.resolve(new Response(JSON.stringify({error:'subscription-required'}),{status:402,headers:{'Content-Type':'application/json'}}));}return nativeFetch(input,init);};
  }
  function privacyToast(){var t=node('div','kiwi-privacy-toast','Mode confidentialité : action désactivée pour protéger le client.');document.body.append(t);setTimeout(function(){t.remove();},2600);}
  function sensitive(el){
    if(!el||el.closest('.kiwi-privacy-bar,.kiwi-entitlement-layer,script,style,nav,.sidebar,[role="tablist"],[data-range]'))return false;
    var direct=Array.prototype.filter.call(el.childNodes,function(n){return n.nodeType===3;}).map(function(n){return n.textContent||'';}).join(' ').trim();
    var s=el.children.length?direct:(el.textContent||'').trim();if(!s)return false;
    return /\d/.test(s)||/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s);
  }
  function mask(root){
    if(!privacy)return;root=root||document.body;if(root.nodeType===1&&sensitive(root))root.classList.add('kiwi-private-value');
    root.querySelectorAll('*').forEach(function(el){if(sensitive(el))el.classList.add('kiwi-private-value');});
    root.querySelectorAll('input[type="number"],input[type="tel"],input[type="email"],input[data-money]').forEach(function(el){el.classList.add('kiwi-private-input');el.readOnly=true;});
  }
  function installPrivacy(){
    if(!privacy||privacyInstalled)return;privacyInstalled=true;document.documentElement.classList.remove('kiwi-privacy-pending');document.documentElement.classList.add('kiwi-privacy-mode');
    var bar=node('div','kiwi-privacy-bar','Mode confidentialité · chiffres masqués · lecture seule');var quit=node('button','',"Quitter");quit.type='button';quit.onclick=function(){params.delete('privacy');location.search=params.toString();};bar.append(quit);document.body.append(bar);
    mask(document.body);var queued=false;new MutationObserver(function(){if(queued)return;queued=true;setTimeout(function(){queued=false;mask(document.body);},40);}).observe(document.body,{childList:true,subtree:true,characterData:true});
    document.addEventListener('submit',function(e){e.preventDefault();e.stopImmediatePropagation();privacyToast();},true);
    document.addEventListener('click',function(e){var el=e.target&&e.target.closest&&e.target.closest('button,[role="button"]');if(!el||el.closest('.kiwi-privacy-bar')||el.closest('nav,.sidebar,[role="tablist"]'))return;if(blockedWord(el)){e.preventDefault();e.stopImmediatePropagation();privacyToast();}},true);
    if(nativeFetch)window.fetch=function(input,init){var method=String((init&&init.method)||'GET').toUpperCase();if(!/^(GET|HEAD|OPTIONS)$/.test(method)){return Promise.resolve(new Response(JSON.stringify({error:'privacy-read-only'}),{status:403,headers:{'Content-Type':'application/json'}}));}return nativeFetch(input,init);};
  }
  function acceptConfig(cfg){
    var s=cfg&&cfg.subscription;pending=!!(s&&s.active===false);trialEnded=!!(s&&s.state==='expired');
    refreshPill();
  }
  /* La pastille dépend de DEUX réponses qui arrivent séparément — l'abonnement
     par /api/config, l'installation par /api/me — et dans un ordre qu'on ne
     choisit pas. Un seul endroit décide donc, rappelé par les deux. */
  function refreshPill(){
    var wantStore=identitySettled&&setupMode()&&hasActiveStore;
    if(pill&&(!!pill.hasAttribute('data-store-pending'))!==wantStore){pill.remove();pill=null;}
    if(pending&&locked()&&identitySettled)showPill();
    else if(wantStore){clearPillTimer();if(modal)closePaywall(false);showStorePill();}
    else{clearPillTimer();if(pill){pill.remove();pill=null;}if(modal&&!locked())closePaywall(false);}
  }
  document.addEventListener('kiwi-config',function(e){acceptConfig(e.detail||window.KiwiConfig);});
  /* L'identité est lue UNE fois, au chargement. Un commerçant qui termine
     l'installation sans recharger la page restait donc « en installation » :
     ses écritures partaient vers un serveur qui les refuse (magasin en
     attente), et l'écran affichait « enregistré », « en ligne ». La fin de
     l'assistant (assets/onboarding.js) le dit ici, dans la même page. */
  document.addEventListener('kiwi-onboarded',function(){onboarded=true;identitySettled=true;refreshPill();});
  function confirmIdentity(state){
    identitySettled=true;
    operator=!!(state&&state.operator===true);privacy=operator&&wantsPrivacy;
    /* Absent ⇒ VRAI : une réponse d'un ancien serveur, un /api/me injoignable
       ou une session sans compte se comportent exactement comme avant. Une
       nouveauté ne doit jamais ouvrir une porte payante en étant absente. */
    if(state&&state.authenticated===true)onboarded=state.onboarded!==false;
    hasActiveStore=!!(state&&Array.isArray(state.stores)&&state.stores.some(function(s){return s&&s.pending===false;}));
    refreshPill();
    document.documentElement.classList.remove('kiwi-privacy-pending');
    if(operator){if(pill){pill.remove();pill=null;}if(modal){modal.remove();modal=null;}document.documentElement.classList.remove('kiwi-entitlement-open');}
    if(privacy)installPrivacy();
  }
  function boot(){
    installSubscription();acceptConfig(window.KiwiConfig);
    document.addEventListener('kiwi-identity',function(e){confirmIdentity(e&&e.detail);},{once:true});
    var identity=window.KiwiIdentity;
    if(identity&&identity.ready&&typeof identity.ready.then==='function')identity.ready.then(confirmIdentity,function(){confirmIdentity(null);});
    else confirmIdentity(null);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  window.KiwiSubscription={active:function(){return !pending;},setup:setupMode,guard:function(){return pending?showPaywall():true;},open:showPaywall,whatsapp:WA};
})();
