/* Kiwi exact-trade workspaces
 * Functional per-tenant boards for trades whose sidebar used to open a
 * relabelled restaurant/shop/spa placeholder. The shared homepage and proven
 * catalogue/stock/finance pages are deliberately left alone. */
(function () {
  'use strict';

  const L = (fr, en, ar) => ({ fr, en, ar });
  const P = (trade, nav, kind, title, subtitle, noun, options) => ({
    trade, nav, kind, title, subtitle, noun, ...(options || {}),
  });
  const pages = [
    P('fastfood','tables','queue',L('Comptoir & bornes','Counter & kiosks','الكاونتر والأكشاك'),L('Suivez les points de commande et les incidents de service.','Track order points and service incidents.','تتبع نقاط الطلب وحوادث الخدمة.'),L('poste','station','نقطة'),{money:false}),
    P('fastfood','kds','queue',L('File de préparation','Preparation queue','قائمة التحضير'),L('Chaque commande avance de la prise en charge à la remise.','Move every order from accepted to handed over.','حرّك كل طلب من الاستلام إلى التسليم.'),L('commande','order','طلب'),{money:true}),
    P('fastfood','channels','schedule',L('Livraison & canaux','Delivery & channels','التوصيل والقنوات'),L('Centralisez les commandes et incidents de chaque canal.','Centralise orders and issues from every channel.','اجمع الطلبات والمشاكل من كل قناة.'),L('course','delivery','توصيل'),{money:true}),

    P('bakery','tables','schedule',L('Précommandes comptoir','Counter pre-orders','طلبات الكاونتر المسبقة'),L('Gâteaux, pains spéciaux et retraits promis aux clients.','Cakes, special breads and promised pickups.','الكعك والخبز الخاص ومواعيد الاستلام.'),L('précommande','pre-order','طلب مسبق'),{money:true}),
    P('bakery','kds','queue',L('Fournées & production','Batches & production','الدفعات والإنتاج'),L('Planifiez les pétrissages, cuissons et sorties de four.','Plan mixing, baking and oven releases.','خطط للعجن والخبز والخروج من الفرن.'),L('fournée','batch','دفعة'),{money:false}),
    P('bakery','waste','checklist',L('Invendus & dons','Unsold & donations','غير المباع والتبرعات'),L('Tracez les invendus, dons et réemplois de fin de journée.','Record end-of-day unsold items, donations and reuse.','سجل غير المباع والتبرعات وإعادة الاستخدام.'),L('lot','batch','دفعة'),{money:true}),

    P('pizzeria','kds','queue',L('File du four','Oven queue','قائمة الفرن'),L('Suivez façonnage, cuisson, découpe et remise.','Track shaping, baking, slicing and hand-off.','تتبع التشكيل والخبز والتقطيع والتسليم.'),L('pizza','pizza','بيتزا'),{money:true}),
    P('pizzeria','delivery','schedule',L('Livraisons','Deliveries','التوصيلات'),L('Adresses, heures promises et état des courses.','Addresses, promised times and delivery status.','العناوين والمواعيد وحالة التوصيل.'),L('livraison','delivery','توصيل'),{money:true}),

    P('traiteur','tables','schedule',L('Planning événements','Event schedule','جدول الفعاليات'),L('Pilotez chaque réception, ses échéances et son état.','Run every event, deadline and status.','أدر كل فعالية ومواعيدها وحالتها.'),L('événement','event','فعالية'),{money:true}),
    P('traiteur','kds','queue',L('Production cuisine','Kitchen production','إنتاج المطبخ'),L('Découpez les événements en lots de production actionnables.','Break events into actionable production batches.','قسّم الفعاليات إلى دفعات إنتاج قابلة للتنفيذ.'),L('lot de production','production batch','دفعة إنتاج'),{money:false}),
    P('traiteur','quotes','schedule',L('Devis & événements','Quotes & events','العروض والفعاليات'),L('Suivez les demandes de devis jusqu’à la confirmation.','Track quote requests through confirmation.','تتبع طلبات العروض حتى التأكيد.'),L('devis','quote','عرض'),{money:true}),
    P('traiteur','deposits','ledger',L('Acomptes & soldes','Deposits & balances','التسبيقات والأرصدة'),L('Gardez une vue nette des montants reçus et restant à encaisser.','Keep a clear view of amounts received and outstanding.','احتفظ برؤية واضحة للمبالغ المقبوضة والمتبقية.'),L('échéance','payment milestone','استحقاق'),{money:true}),

    P('foodtruck','tables','schedule',L('Emplacements & tournées','Spots & rounds','المواقع والجولات'),L('Préparez les arrêts, horaires et autorisations de la tournée.','Plan stops, hours and route permits.','خطط للمحطات والمواعيد والتراخيص.'),L('arrêt','stop','محطة'),{money:false}),
    P('foodtruck','kds','queue',L('File de service','Service queue','قائمة الخدمة'),L('Gardez la préparation rapide même pendant le rush.','Keep preparation moving during the rush.','حافظ على سرعة التحضير وقت الذروة.'),L('commande','order','طلب'),{money:true}),
    P('foodtruck','vehicle','checklist',L('Camion & tournée','Truck & route','الشاحنة والجولة'),L('Ouverture, énergie, eau, froid et fermeture du camion.','Opening, power, water, cold chain and truck close.','الفتح والطاقة والماء والتبريد وإغلاق الشاحنة.'),L('contrôle','check','فحص'),{money:false}),

    P('epicerie','returns','checklist',L('Retours & casse','Returns & breakage','المرتجعات والتالف'),L('Tracez les retours, écarts, produits cassés et pertes.','Track returns, discrepancies, breakage and loss.','تتبع المرتجعات والفروقات والتالف والخسائر.'),L('incident','incident','حادث'),{money:true}),
    P('epicerie','credit','ledger',L('Ardoises et avances','Tabs and advances','الديون والتسبيقات'),L('Suivez chaque crédit client et son règlement, sans perdre le contexte.','Track every customer credit and settlement with full context.','تتبع كل دين للعميل وتسويته مع كامل التفاصيل.'),L('crédit','credit entry','دين'),{money:true,sidebar:false}),
    P('epicerie','suppliers','schedule',L('Fournisseurs','Suppliers','الموردون'),L('Commandes, livraisons attendues et problèmes fournisseur.','Orders, expected deliveries and supplier issues.','الطلبات والتوصيلات المتوقعة ومشاكل الموردين.'),L('livraison fournisseur','supplier delivery','توصيل مورد'),{money:true}),
    P('epicerie','weighed','catalog',L('Produits au poids','Weighed products','المنتجات بالوزن'),L('Les produits du catalogue vendus à la balance : leur prix est alors le prix du kilo (ou du litre).','Catalogue products sold by weight: their price is then the price per kilo (or litre).','منتجات الكتالوج التي تباع بالميزان: سعرها هو سعر الكيلوغرام (أو اللتر).'),L('produit','product','منتج'),{money:false,date:false}),

    P('pharmacie','returns','checklist',L('Retours laboratoires','Lab returns','مرتجعات المختبرات'),L('Isolez et suivez chaque lot retourné au laboratoire.','Isolate and follow every lot returned to the lab.','اعزل وتتبع كل دفعة معادة للمختبر.'),L('retour','return','إرجاع'),{money:true}),
    P('pharmacie','prescriptions','queue',L('Ordonnances','Prescriptions','الوصفات الطبية'),L('Une file claire de la réception à la délivrance.','A clear queue from intake to dispensing.','قائمة واضحة من الاستلام إلى التسليم.'),L('ordonnance','prescription','وصفة'),{money:true}),
    P('pharmacie','insurers','ledger',L('Tiers payant','Third-party payer','الدفع من طرف ثالث'),L('Chaque part mutuelle à facturer, de l’envoi au règlement. Kiwi ne transmet rien à l’organisme : vous gardez la main.','Every third-party share to bill, from submission to payment. Kiwi sends nothing to the payer: you stay in control.','كل حصة طرف ثالث للفوترة، من الإرسال إلى الأداء. لا يرسل Kiwi شيئاً إلى الجهة: أنتم من يتحكم.'),L('dossier','claim','ملف'),{money:true}),
    P('pharmacie','expiries','checklist',L('Lots à surveiller','Expiry watch','مراقبة الصلاحية'),L('Les lots que vous saisissez ici, avec leur péremption. La caisse vend d’abord celui qui périme le plus tôt et ne vend jamais un lot périmé.','The lots you enter here, with their expiry date. The till sells the earliest expiry first and never sells an expired lot.','الدفعات التي تدخلونها هنا مع تاريخ انتهائها. يبيع الصندوق أولاً الأقرب انتهاءً ولا يبيع دفعة منتهية أبداً.'),L('lot','lot','دفعة'),{money:true}),
    P('pharmacie','drugs','catalog',L('Fiches médicaments','Drug sheets','بطاقات الأدوية'),L('Ordonnance, remboursement, froid : ce que la caisse doit savoir de chaque produit de votre catalogue.','Prescription, reimbursement, cold chain: what the till needs to know about each catalogue product.','وصفة وتعويض وتبريد: ما يحتاج الصندوق معرفته عن كل منتج في الكتالوج.'),L('fiche','sheet','بطاقة'),{money:false,date:false}),
    P('pharmacie','payers','catalog',L('Organismes & taux','Payers & rates','الجهات والنسب'),L('Les organismes que vous facturez et le taux que vous appliquez à chacun. Sans organisme saisi, la caisse ne découpe aucune part.','The payers you bill and the rate you apply to each. With none entered, the till splits no share.','الجهات التي تفوترونها والنسبة المطبقة على كل واحدة. بدون جهة مدخلة لا يقسّم الصندوق أي حصة.'),L('organisme','payer','جهة'),{money:false,date:false}),
    P('pharmacie','duty','schedule',L('Gardes & relève','Duty & handover','الحراسة والتسليم'),L('Organisez les gardes et les points de relève importants.','Organise duty shifts and important handover notes.','نظم الحراسة وملاحظات التسليم المهمة.'),L('relève','handover','تسليم'),{money:false}),

    P('librairie','returns','checklist',L('Retours éditeurs','Publisher returns','مرتجعات الناشرين'),L('Regroupez les titres à retourner et leur validation.','Group titles to return and their approval.','اجمع العناوين المراد إرجاعها وموافقتها.'),L('retour','return','إرجاع'),{money:true}),
    P('librairie','bookorders','queue',L('Commandes spéciales','Special orders','الطلبات الخاصة'),L('Retrouvez chaque demande lecteur jusqu’à sa remise.','Follow every reader request through hand-off.','تتبع كل طلب قارئ حتى التسليم.'),L('commande','order','طلب'),{money:true}),
    P('librairie','schoollists','checklist',L('Listes scolaires','School lists','اللوائح المدرسية'),L('Une liste par école et niveau, lue contre votre catalogue par la caisse, qui la met au panier à vos prix.','One list per school and year, read against your catalogue by the till, which adds it to the basket at your prices.','لائحة لكل مدرسة ومستوى، يقرؤها الصندوق على كتالوجكم ويضيفها إلى السلة بأسعاركم.'),L('liste','list','لائحة'),{money:true}),

    P('fleuriste','returns','checklist',L('Pertes & invendus','Waste & unsold','الفاقد وغير المباع'),L('Mesurez les pertes par variété et par arrivage.','Measure waste by variety and arrival.','قس الخسائر حسب الصنف والوصول.'),L('perte','loss','خسارة'),{money:true}),
    P('fleuriste','flowerorders','schedule',L('Commandes & occasions','Orders & occasions','الطلبات والمناسبات'),L('Brief, carte, budget et heure promise dans une seule fiche.','Brief, card, budget and promised time in one record.','التفاصيل والبطاقة والميزانية والموعد في ملف واحد.'),L('commande','order','طلب'),{money:true}),
    P('fleuriste','delivery','schedule',L('Tournée livraisons','Delivery route','جولة التوصيل'),L('Ordonnez les courses et suivez chaque remise.','Sequence deliveries and track every hand-off.','رتب التوصيلات وتتبع كل تسليم.'),L('livraison','delivery','توصيل'),{money:true}),
    P('fleuriste','freshness','checklist',L('Fraîcheur & pertes','Freshness & waste','الطزاجة والفاقد'),L('Repérez les arrivages à travailler en priorité.','Spot arrivals that need priority handling.','حدد الواردات التي تحتاج أولوية.'),L('arrivage','arrival','وصول'),{money:true}),

    P('spa','appointments','schedule',L('Agenda & cabines','Diary & rooms','المواعيد والغرف'),L('Rendez-vous, cabine et préparation au même endroit.','Appointments, room and preparation in one place.','المواعيد والغرفة والتحضير في مكان واحد.'),L('rendez-vous','appointment','موعد'),{money:true}),
    P('spa','services','catalog',L('Soins & rituels','Treatments & rituals','العلاجات والطقوس'),L('Tenez les durées, prix et protocoles à jour.','Keep durations, prices and protocols current.','حافظ على تحديث المدد والأسعار والبروتوكولات.'),L('soin','treatment','علاج'),{money:true,date:false}),
    P('spa','practitioners','people',L('Praticien·ne·s','Practitioners','الممارسون'),L('Spécialités, disponibilité et notes d’équipe.','Specialties, availability and team notes.','التخصصات والتوفر وملاحظات الفريق.'),L('praticien·ne','practitioner','ممارس'),{money:false,date:false}),
    P('spa','clients','people',L('Parcours clients','Guest journeys','مسار العملاء'),L('Préférences, contre-indications et suivi relationnel.','Preferences, contraindications and relationship history.','التفضيلات وموانع الاستعمال وتتبع العلاقة.'),L('client','guest','عميل'),{money:false,date:false}),
    P('spa','products','catalog',L('Boutique & produits','Shop & products','المتجر والمنتجات'),L('Les produits que vous vendez au comptoir, avec leur prix.','The products you sell at the counter, with their price.','المنتجات التي تبيعها في الكاونتر مع أسعارها.'),L('produit','product','منتج'),{money:true,date:false}),
    P('spa','packages','ledger',L('Cures & cartes cadeaux','Packages & gift cards','الباقات وبطاقات الهدايا'),L('Suivez les séances consommées, restantes et les cartes cadeaux.','Track used and remaining sessions and gift cards.','تتبع الجلسات المستعملة والمتبقية وبطاقات الهدايا.'),L('formule','package','باقة'),{money:true}),

    P('coiffure','appointments','schedule',L('Agenda & rendez-vous','Diary & appointments','المفكرة والمواعيد'),L('Heure, prestation, fauteuil et préparation client.','Time, service, chair and client preparation.','الوقت والخدمة والكرسي وتحضير العميل.'),L('rendez-vous','appointment','موعد'),{money:true}),
    P('coiffure','services','catalog',L('Prestations & forfaits','Services & packages','الخدمات والباقات'),L('Prix, durée et protocole de chaque prestation.','Price, duration and protocol for every service.','السعر والمدة والبروتوكول لكل خدمة.'),L('prestation','service','خدمة'),{money:true,date:false}),
    P('coiffure','practitioners','people',L('Coiffeur·euse·s','Stylists','المصففون'),L('Spécialités, planning et suivi de l’équipe.','Specialties, schedule and team follow-up.','التخصصات والجدول وتتبع الفريق.'),L('coiffeur·euse','stylist','مصفف'),{money:false,date:false}),
    P('coiffure','clients','people',L('Fiches clients','Client records','ملفات العملاء'),L('Préférences, historique et consentements dans une fiche utile.','Preferences, history and consent in a useful record.','التفضيلات والسجل والموافقات في ملف مفيد.'),L('client','client','عميل'),{money:false,date:false}),
    P('coiffure','formulas','catalog',L('Formules couleur','Colour formulas','تركيبات الصبغة'),L('Mémorisez les mélanges et résultats validés par client.','Save mixtures and client-approved results.','احفظ الخلطات والنتائج المعتمدة لكل عميل.'),L('formule','formula','تركيبة'),{money:false,date:false}),
    P('coiffure','chairs','queue',L('Fauteuils & flux','Chairs & flow','الكراسي والتدفق'),L('Visualisez attente, prise en charge et fin de prestation.','See waiting, in service and service completion.','اعرض الانتظار والخدمة ونهاية الخدمة.'),L('passage','visit','زيارة'),{money:true}),

    P('sport','appointments','schedule',L('Planning & cours','Schedule & classes','الجدول والحصص'),L('Cours, capacité et suivi de remplissage.','Classes, capacity and attendance tracking.','الحصص والسعة وتتبع الحضور.'),L('cours','class','حصة'),{money:true}),
    P('sport','services','catalog',L('Abonnements & cours','Memberships & classes','الاشتراكات والحصص'),L('Offres, durées, prix et conditions clairement tenus.','Keep plans, durations, prices and terms clear.','حافظ على وضوح العروض والمدد والأسعار والشروط.'),L('offre','plan','عرض'),{money:true,date:false}),
    P('sport','practitioners','people',L('Coachs','Coaches','المدربون'),L('Spécialités, disponibilités et cours assignés.','Specialties, availability and assigned classes.','التخصصات والتوفر والحصص المسندة.'),L('coach','coach','مدرب'),{money:false,date:false}),
    P('sport','clients','people',L('Adhérents','Members','الأعضاء'),L('Statut, formule et notes utiles pour chaque adhérent.','Status, plan and useful notes for every member.','الحالة والاشتراك والملاحظات لكل عضو.'),L('adhérent','member','عضو'),{money:true,date:false}),
    P('sport','checkins','queue',L('Contrôle d’accès','Access control','مراقبة الدخول'),L('Une file de passages fiable pour l’accueil.','A reliable check-in flow for the front desk.','تدفق دخول موثوق للاستقبال.'),L('passage','check-in','دخول'),{money:false}),
    P('sport','shop','catalog',L('Comptoir, coaching & pass','Counter, coaching & passes','الكاونتر والتدريب والتذاكر'),L('Articles du comptoir, packs de séances et pass visiteur, avec leur prix.','Counter items, session packs and visitor passes, with their price.','أصناف الكاونتر وباقات الحصص وتذاكر الزوار مع أسعارها.'),L('article','item','صنف'),{money:true,date:false}),
    P('sport','renewals','ledger',L('Renouvellements','Renewals','التجديدات'),L('Anticipez les échéances et suivez les relances.','Anticipate expiry dates and track follow-ups.','توقع تواريخ الانتهاء وتتبع المتابعات.'),L('renouvellement','renewal','تجديد'),{money:true}),

    P('autre','workflows','queue',L('Suivi d’activité','Work tracking','تتبع النشاط'),L('Créez votre propre flux et faites avancer chaque dossier.','Create your own flow and move every job forward.','أنشئ مسارك الخاص وحرّك كل ملف.'),L('dossier','job','ملف'),{money:true}),
    P('autre','returns','checklist',L('Retours & incidents','Returns & incidents','المرتجعات والحوادث'),L('Conservez un historique clair des exceptions de votre activité.','Keep a clear history of business exceptions.','احتفظ بسجل واضح لاستثناءات نشاطك.'),L('incident','incident','حادث'),{money:true}),
  ];

  const map = Object.create(null);
  pages.forEach((p) => { map[p.trade + ':' + p.nav] = p; });
  const pick = (o) => o == null ? '' : (o[lang()] ?? o.fr ?? '');
  const lang = () => (window.KiwiI18n?.getLang?.() || 'fr');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const UI = {
    add:L('Ajouter','Add','إضافة'), edit:L('Modifier','Edit','تعديل'), remove:L('Supprimer','Delete','حذف'), advance:L('Étape suivante','Next step','المرحلة التالية'),
    active:L('Actifs','Active','نشطة'), alerts:L('À surveiller','Needs attention','تحتاج متابعة'), balance:L('Solde ouvert','Open balance','الرصيد المفتوح'), sales:L("Ventes aujourd’hui",'Sales today','مبيعات اليوم'),
    emptyTitle:L('Rien d’enregistré pour l’instant.','Nothing recorded yet.','لا شيء مسجل بعد.'),
    emptyHint:L('Ajoutez la première fiche : elle se retrouve sur tous vos appareils.','Add the first record: it shows on all your devices.','أضف أول ملف: يظهر على جميع أجهزتك.'),
    name:L('Nom ou référence','Name or reference','الاسم أو المرجع'), date:L('Date ou échéance','Date or deadline','التاريخ أو الموعد'), amount:L('Montant (MAD)','Amount (MAD)','المبلغ (درهم)'), status:L('Statut','Status','الحالة'), note:L('Détails utiles','Useful details','تفاصيل مفيدة'),
    cancel:L('Annuler','Cancel','إلغاء'), save:L('Enregistrer','Save','حفظ'), saved:L('Enregistré','Saved','تم الحفظ'), deleted:L('Supprimé','Deleted','تم الحذف'),
    deleteTitle:L('Supprimer cet élément ?','Delete this item?','حذف هذا العنصر؟'), deleteHint:L('Il disparaîtra aussi des autres appareils synchronisés.','It will also disappear from synced devices.','سيختفي أيضاً من الأجهزة المتزامنة.'),
    gone:L('Produit supprimé du catalogue','Product removed from the catalogue','منتج محذوف من الكتالوج'),
    noProducts:L('Votre catalogue est vide. Ajoutez d’abord vos produits dans l’inventaire.','Your catalogue is empty. Add your products in the inventory first.','الكتالوج فارغ. أضيفوا منتجاتكم أولاً في المخزون.'),
    currency:L('MAD','MAD','درهم'), noDate:L('Sans échéance','No deadline','بدون موعد'), required:L('Ce champ est obligatoire.','This field is required.','هذا الحقل إلزامي.'), invalid:L('Vérifiez cette valeur.','Check this value.','تحقق من هذه القيمة.'), unique:L('Cette référence existe déjà.','This reference already exists.','هذا المرجع موجود بالفعل.'),
  };
  const STATUS = {
    queue:[L('À prendre','To accept','للاستلام'),L('En cours','In progress','قيد التنفيذ'),L('Prêt','Ready','جاهز'),L('Terminé','Done','مكتمل')],
    schedule:[L('À confirmer','To confirm','للتأكيد'),L('Confirmé','Confirmed','مؤكد'),L('En cours','In progress','قيد التنفيذ'),L('Terminé','Done','مكتمل')],
    checklist:[L('À traiter','To do','للمعالجة'),L('En cours','In progress','قيد التنفيذ'),L('Terminé','Done','مكتمل')],
    ledger:[L('Ouvert','Open','مفتوح'),L('Partiel','Partial','جزئي'),L('Réglé','Settled','مسوى')],
    catalog:[L('Actif','Active','نشط'),L('En pause','Paused','متوقف'),L('Archivé','Archived','مؤرشف')],
    people:[L('Actif','Active','نشط'),L('En pause','Paused','متوقف'),L('Archivé','Archived','مؤرشف')],
  };

  let openPage = null;
  let cloud = null;
  function venue() { try { return window.KiwiVenue?.getCurrentVenueData?.() || {}; } catch (_) { return {}; } }
  function venueId() { const v = venue(); return String(v.id || window.KiwiVenue?.getVenue?.() || 'venue'); }
  function trade() { const v=venue(),raw=String(v.subtype || v.type || '');return ({boulangerie:'bakery',gym:'sport'}[raw]||raw); }
  function key() { return 'kiwi:workspaces:v1:' + venueId(); }
  function blank() { return { trade: trade(), records: {} }; }
  function read() {
    try {
      const d = JSON.parse(localStorage.getItem(key()) || 'null');
      return d && d.records && typeof d.records === 'object' ? d : blank();
    } catch (_) { return blank(); }
  }
  function write(d) {
    const safe = d && d.records ? d : blank();
    safe.trade = trade() || safe.trade || '';
    try { localStorage.setItem(key(), JSON.stringify(safe)); } catch (_) {}
    if (openPage && config(openPage.nav)) render(openPage.nav);
  }
  function merge(a, b) {
    const out = { trade: (a && a.trade) || (b && b.trade) || trade(), records: {} };
    const ar = (a && a.records) || {}, br = (b && b.records) || {};
    new Set(Object.keys(ar).concat(Object.keys(br))).forEach((nav) => {
      const byId = Object.create(null);
      [].concat(ar[nav] || [], br[nav] || []).forEach((r) => {
        if (!r || !r.id) return;
        const prev = byId[r.id];
        if (!prev || (+r.updatedAt || 0) >= (+prev.updatedAt || 0)) byId[r.id] = r;
      });
      out.records[nav] = Object.values(byId).sort((x,y) => (+y.updatedAt||0)-(+x.updatedAt||0)).slice(0,500);
    });
    return out;
  }
  function bindCloud() {
    if (!cloud && window.KiwiCloudDoc?.attach) {
      cloud = window.KiwiCloudDoc.attach({
        feature:'workspaces', read, write, merge,
        isEmpty:(d) => !d || !d.records || !Object.values(d.records).some((a) => Array.isArray(a) && a.some((r) => r && !r.deletedAt)),
        localKey:key,
      });
    }
    try { cloud?.bind?.(); } catch (_) {}
  }
  function config(nav) { return map[trade() + ':' + nav] || null; }
  /* `sidebar:false` : la page s'ouvre par un lien, l'entrée du menu va ailleurs
     (l'ardoise de l'épicerie : le menu ouvre le carnet du patron, assets/pages-pro/credit-book.js). */
  function sidebarPage(nav) { const cfg = config(nav); return cfg && cfg.sidebar !== false ? cfg : null; }
  function rows(nav, includeDeleted) {
    const a = read().records[nav] || [];
    return includeDeleted ? a.slice() : a.filter((r) => !r.deletedAt);
  }
  function saveRecord(cfg, record) {
    record = window.KiwiTradeSchema?.stockLoss?.(cfg.trade, cfg.nav, record) || record;
    const d = read(), all = (d.records[cfg.nav] || []).slice();
    const i = all.findIndex((r) => r.id === record.id);
    if (i < 0) all.unshift(record); else all[i] = record;
    d.records[cfg.nav] = all.slice(0,500); write(d); bindCloud(); cloud?.push?.(0);
  }
  /* « Aujourd'hui » = la journée commerciale du magasin (coupure à 5 h, fuseau du commerce), pas le
     minuit de l'appareil : même fenêtre que le rapport journalier et la caisse. */
  function businessWindow() {
    /* « Aujourd'hui » finit à Infinity dans KiwiDateRange (la journée est en cours) : c'est une borne valide. */
    try { const b=window.KiwiDateRange?.bounds?.('aujourdhui'); if (b && Number.isFinite(+b[0]) && +b[1] > +b[0]) return {from:+b[0],to:+b[1]}; } catch (_) {}
    try {
      const R=window.KiwiDayReport;
      if(R?.businessDay&&R?.dayBounds){const b=R.dayBounds(R.businessDay(Date.now()));if(b&&b.from&&b.to)return b;}
    } catch (_) {}
    const a=new Date();a.setHours(0,0,0,0);return {from:a.getTime(),to:a.getTime()+86400000};
  }
  function currentSales() {
    try { return window.KiwiSales?.list?.(venueId()) || []; } catch (_) { return []; }
  }
  function dayKey(value) {
    if (!value) return '';
    const d = new Date(value.length === 10 ? value + 'T12:00:00' : value);
    return Number.isNaN(d.getTime()) ? '' : [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  /* Les centimes comptent : 330,50 MAD ne devient pas « 331 » (un prix réel n'est plus un entier de démo). */
  function money(n) {
    const v = Math.round((+n || 0) * 100) / 100, frac = Math.abs(v - Math.round(v)) > 0.004;
    try { return v.toLocaleString(lang()==='ar'?'ar-MA':'fr-FR', { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: frac ? 2 : 0 }); } catch (_) { return String(v); }
  }
  function displayDate(v) {
    if (!v) return pick(UI.noDate);
    try { return new Date(v + 'T12:00:00').toLocaleDateString(lang()==='ar'?'ar-MA':lang(), { day:'numeric', month:'short', year:'numeric' }); } catch (_) { return v; }
  }
  function schema(cfg) { return window.KiwiTradeSchema?.get?.(cfg.trade, cfg.nav) || null; }
  function statusList(cfg) { return schema(cfg)?.stages || STATUS[cfg.kind] || STATUS.queue; }
  function statusLabel(cfg, index) { const a=statusList(cfg); return pick(a[Math.max(0,Math.min(a.length-1,+index||0))]); }
  function allRecords() { return read().records || {}; }
  function fieldById(sc,id){return sc?.fields?.find((f)=>f.id===id)||null;}
  function relationLabel(sc,field,value){if(!value)return'';const opt=window.KiwiTradeSchema?.relationOptions?.(sc,allRecords(),field)?.find((x)=>x.value===value);return opt?.label||value;}
  function displayValue(sc,id,value){
    const f=fieldById(sc,id);if(value==null||value==='')return'';
    if(f?.type==='checkbox')return value?pick(L('Oui','Yes','نعم')):pick(L('Non','No','لا'));
    if(f?.type==='product')return window.KiwiTradeSchema.productName(value)||pick(UI.gone);
    if(f?.suffix)return String(value).replace('.',',')+' '+f.suffix;
    if(f?.type==='money'||/balance$|cost$|price$|fee$|target$/i.test(id))return money(value)+' '+pick(UI.currency);
    if(f?.type==='date'||f?.type==='datetime-local')try{return new Date(value+(f.type==='date'?'T12:00:00':'')).toLocaleString(lang()==='ar'?'ar-MA':lang(),f.type==='date'?{day:'numeric',month:'short',year:'numeric'}:{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}catch(_){return value;}
    if(f?.type==='select'){const o=(f.values||[]).find((x)=>x.value===value);return o?pick(o.label):value;}
    if(f?.type==='relation')return relationLabel(sc,f,value);
    return String(value);
  }
  /* Les pictogrammes sont des Material Symbols (assets/icons/material/), jamais dessinés à la main. */
  const ICON = {
    add:'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    del:'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
    inbox:'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-120H640q-30 38-71.5 59T480-240q-47 0-88.5-21T320-320H200v120Zm349-142q31-22 43-58h168v-360H200v360h168q12 36 43 58t69 22q38 0 69-22ZM200-200h560-560Z',
  };
  const ic = (k) => `<svg viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${ICON[k]}"/></svg>`;
  const num = (n, d) => {
    const o = { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 0 : d };
    try { return (+n || 0).toLocaleString(lang() === 'ar' ? 'ar-MA' : 'fr-FR', o); } catch (_) { return String(n); }
  };
  /* Les mots du gabarit : sentence case, une seule fois chacun. */
  const PG = {
    records:L('Fiches saisies','Entered records','الملفات المُدخلة'), actions:L('Actions','Actions','إجراءات'),
    todayCount:(n)=>L(n+(n>1?' ventes':' vente'), n+(n===1?' sale':' sales'), n===0?'لا مبيعات':n===1?'عملية بيع واحدة':n===2?'عمليتا بيع':num(n)+(n<=10?' عمليات بيع':' عملية بيع')),
    sheets:(n)=>L(n+(n>1?' fiches':' fiche'), n+(n===1?' record':' records'), n===1?'ملف واحد':n===2?'ملفان':num(n)+(n<=10?' ملفات':' ملفاً')),
    done:(n)=>L(n+(n>1?' terminées':' terminée'), n+' done', num(n)+' منتهية'),
    add:(noun)=>L('Ajouter '+noun.fr, 'Add '+noun.en, 'إضافة '+noun.ar),
  };
  const MONEY_CELL = /^[\p{N}\s.,\u00a0\u202f٫٬]+\s(MAD|درهم)$/u;
  /* Une fiche fait avancer son état jusqu'à la dernière étape ; la couleur dit seulement ce qui compte. */
  function tone(cfg, r, sc) {
    const a = statusList(cfg), i = +r.status || 0, key = sc ? sc.stageKey : '';
    if (key === 'catalog') return i === 1 ? 'good' : 'neutral';
    if (key === 'active' || (!sc && (cfg.kind === 'catalog' || cfg.kind === 'people'))) return i === 0 ? 'good' : 'neutral';
    return i >= a.length - 1 ? 'good' : 'neutral';
  }
  const badge = (t, text) => `<span class="kpg-badge ${t}">${esc(text)}</span>`;
  function alertBadges(d) {
    return (d?.late ? badge('bad', pick(L('Échéance dépassée','Overdue','تجاوز الموعد'))) : '') + (d?.expired ? badge('bad', pick(L('Expiré','Expired','منتهي'))) : '')
      + (d?.expiring ? badge('warn', pick(L('Expire bientôt','Expiring soon','ينتهي قريباً'))) : '') + (d?.belowThreshold ? badge('warn', pick(L('Sous le seuil','Below threshold','تحت الحد'))) : '');
  }
  const META_LABEL = {balance:L('Solde','Balance','الرصيد'),claimBalance:L('Reste','Outstanding','المتبقي'),sessionsLeft:L('Séances restantes','Sessions left','الجلسات المتبقية'),spotsLeft:L('Places restantes','Spots left','الأماكن المتبقية'),wasteQty:L('Perte','Waste','الخسارة')};
  /* Le tableau des fiches : le nom, l'état, ce que la fiche dit d'utile, puis ses trois gestes. */
  function recordsTable(cfg, list) {
    const sc = schema(cfg), a = statusList(cfg);
    const cols = (sc?.card || []).filter((id) => list.some((r) => { const rich = sc ? window.KiwiTradeSchema.derived(sc, r) : r, v = rich.values || rich; return v[id] !== '' && v[id] != null && v[id] !== false && !(id === 'purchaseCost' && !+v[id]); }));
    const colLabel = (id) => pick(fieldById(sc, id)?.label || META_LABEL[id] || L(id, id, id));
    const money1 = cols.find((id) => { const f = fieldById(sc, id); return f?.type === 'money' || /balance$/i.test(id); });
    const nameLabel = pick(fieldById(sc, 'title')?.label || UI.name);
    const head = `<tr><th>${esc(nameLabel)}</th><th>${esc(pick(UI.status))}</th>${cols.map((id) => `<th${id === money1 ? ' class="k"' : ''}>${esc(colLabel(id))}</th>`).join('')}<th><span class="tw-sr">${esc(pick(PG.actions))}</span></th></tr>`;
    const rowsHtml = list.map((r) => {
      const rich = sc ? window.KiwiTradeSchema.derived(sc, r) : r, v = rich.values || rich, done = (+r.status || 0) >= a.length - 1;
      const cells = cols.map((id) => { const t = displayValue(sc, id, v[id]); const f = fieldById(sc, id), nw = f && (f.type === 'date' || f.type === 'datetime-local' || f.type === 'tel');
        return `<td data-l="${esc(colLabel(id))}"${id === money1 ? ' class="k"' : !t ? ' class="z"' : nw ? ' class="tw-n"' : ''}>${esc(t)}</td>`; }).join('');
      return `<tr data-tw-id="${esc(r.id)}"><td data-l="${esc(nameLabel)}">${esc(r.title)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</td>`
        + `<td>${badge(tone(cfg, r, sc), statusLabel(cfg, r.status))}${alertBadges(rich.derived)}</td>${cells}`
        + `<td class="tw-act">${done ? '' : `<button type="button" class="kb sm" data-tw-next="${esc(r.id)}">${esc(pick(UI.advance))}</button>`}<button data-activation=write type="button" class="kb sm" data-tw-edit="${esc(r.id)}">${esc(pick(UI.edit))}</button><button data-activation=write type="button" class="kb-icon sm" data-tw-delete="${esc(r.id)}" aria-label="${esc(pick(UI.remove))}" title="${esc(pick(UI.remove))}">${ic('del')}</button></td></tr>`;
    }).join('');
    return `<table class="kpg-rows tw-rows${cols.length>5?' tw-fold':''}"><thead>${head}</thead><tbody>${rowsHtml}</tbody></table>`;
  }
  /* ── Ce que la caisse a déjà enregistré ──────────────────────────────────────
     Les planches ci-dessous sont des fiches saisies à la main. Le traiteur,
     la pizzeria et la boulangerie ont pourtant leur vrai métier SUR LA CAISSE
     (devis, échéances, livraisons, fournées, gâteaux) : le tableau de bord disait
     « Tout est prêt pour commencer » devant un carnet de devis plein. On lit donc
     l'état de la caisse (document `verticalops`, assets/vertical-state.js) et on
     l'affiche en LECTURE SEULE au-dessus des fiches, avec ce que la caisse sait et
     rien de plus. Démo : jamais, la caisse de démo n'enregistre rien. */
  const TILL = {
    title:L('Depuis la caisse','From the till','من الصندوق'), hint:L('Lecture seule, enregistré par la caisse.','Read only, recorded by the till.','للقراءة فقط، مسجل من الصندوق.'),
    name:L('Nom','Name','الاسم'), client:L('Client','Customer','العميل'), date:L('Date','Date','التاريخ'), total:L('Montant','Amount','المبلغ'), received:L('Reçu','Received','المستلم'), left:L('Reste','Remaining','المتبقي'),
    next:L('Prochaine échéance','Next instalment','القسط التالي'), guests:L('Invités','Guests','المدعوون'), place:L('Lieu','Venue','المكان'), late:L('Échéance dépassée','Overdue','تجاوز الموعد'),
    quote:L('Devis envoyé','Quote sent','عرض مرسل'), confirmed:L('Confirmé','Confirmed','مؤكد'), partial:L('Acompte reçu','Deposit received','تم استلام التسبيق'), delivered:L('Livré','Delivered','تم التسليم'),
    cooking:L('En cuisine','In the kitchen','في المطبخ'), ready:L('Prête','Ready','جاهزة'), onRoad:L('En course','On the road','في الطريق'), done:L('Livrée','Delivered','تم التوصيل'),
    zone:L('Zone','Area','المنطقة'), address:L('Adresse','Address','العنوان'), paid:L('Payée','Paid','مدفوعة'), toPay:L('À encaisser','To collect','للتحصيل'),
    pickup:L('Retrait','Pickup','الاستلام'), balance:L('Solde','Balance','الرصيد'), cake:L('Gâteau','Cake','كعكة'), prep:L('En préparation','In preparation','قيد التحضير'),
    batchPlanned:L('Prévue','Planned','مبرمجة'), batchOven:L('Au four','In the oven','في الفرن'), batchOut:L('Sortie','Out','خرجت'), time:L('Heure','Time','الساعة'),
    pizzas:L('Pizzas','Pizzas','البيتزا'), queued:L('En file','Queued','في الانتظار'), baking:L('Au four','Baking','في الفرن'), orders:L('Commande','Order','الطلب'),
    donation:L('Don du soir','Evening donation','تبرع المساء'), pieces:L('Pièces','Pieces','القطع'), beneficiary:L('Bénéficiaire','Recipient','المستفيد'),
    owed:L('À régler','To settle','للتسديد'), since:L('Plus ancienne dette','Oldest debt','أقدم دين'), lastPay:L('Dernier règlement','Last payment','آخر تسديد'),
    phone:L('Téléphone','Phone','الهاتف'), stale:L('Plus de 30 jours','Over 30 days','أكثر من 30 يوماً'), owedTotal:L('dû au total','owed in total','مستحق إجمالاً'),
  };
  function tillDoc(vertical) {
    try {
      if (!window.KiwiEnv?.isReal?.()) return null;
      const VS = window.KiwiVerticalState;
      const d = VS?.store?.get?.(venueId());
      const row = d && d.verticals && d.verticals[vertical];
      return row && row.data ? row.data : null;
    } catch (_) { return null; }
  }
  function when(v, withTime) {
    if (!v) return '';
    const d = new Date(v); if (Number.isNaN(d.getTime())) return '';
    try { return d.toLocaleString(lang()==='ar'?'ar-MA':lang(), withTime ? { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' } : { day:'numeric', month:'short' }); } catch (_) { return ''; }
  }
  const mad = (n) => money(n) + ' ' + pick(UI.currency);
  /* L'ardoise de l'épicerie : un journal de dettes et de règlements par client
     (assets/pos-epicerie.js, CARNET). Le solde est la différence ; la plus
     ancienne dette encore ouverte se lit en appliquant les règlements aux dettes
     dans l'ordre (premier noté, premier réglé), comme sur la caisse. */
  const owedOf = (c) => (c.hist || []).reduce((n, h) => n + (h && h.type === 'debt' ? (+h.amt || 0) : h && h.type === 'pay' ? -(+h.amt || 0) : 0), 0);
  const REFUND = {
    note:L('Enregistrez le virement effectué au client.','Record the bank transfer made to the customer.','سجل التحويل البنكي المنفذ للعميل.'),
    action:L("Rembourser l'avance",'Refund advance','رد التسبيق'),
    available:L('Avance remboursable','Refundable advance','التسبيق القابل للاسترداد'),
    amount:L('Montant à rembourser par virement (MAD)','Amount to refund by bank transfer (MAD)','المبلغ المسترد بتحويل بنكي (درهم)'),
    cap:L('Le montant dépasse l’avance restante.','The amount exceeds the remaining advance.','المبلغ يتجاوز التسبيق المتبقي.'),
    error:L('Remboursement impossible. Vérifiez votre accès propriétaire et la connexion, puis réessayez.','Refund unavailable. Check owner access and connection, then retry.','تعذر الاسترداد. تحقق من صلاحية المالك والاتصال ثم أعد المحاولة.'),
    uncertain:L('Résultat incertain : le virement a peut-être été enregistré. Actualisez le carnet avant de réessayer ; la même opération ne paie pas deux fois.','Uncertain result: the transfer may have been recorded. Refresh the book before retrying; the same operation will not pay twice.','نتيجة غير مؤكدة: ربما سُجّل التحويل. حدّث السجل قبل إعادة المحاولة؛ العملية نفسها لا تُدفع مرتين.'),
    stale:L('Remboursement enregistré, mais le carnet n’a pas pu être actualisé. Rechargez la page.','Refund recorded, but the book could not be refreshed. Reload the page.','سُجّل الاسترداد لكن تعذر تحديث السجل. أعد تحميل الصفحة.'),
    done:L('Remboursement enregistré par virement.','Bank transfer refund recorded.','تم تسجيل الاسترداد بتحويل بنكي.'),
    hint:L('Journal de caisse, remboursements enregistrés par virement.','Till ledger, refunds recorded by bank transfer.','سجل الصندوق، المبالغ المستردة مسجلة بتحويل بنكي.'),
    history:L('Remboursements enregistrés','Recorded refunds','المبالغ المستردة المسجلة'),
    confirm:L('Confirmer le remboursement par virement','Confirm bank transfer refund','تأكيد الاسترداد بتحويل بنكي'),
  };
  const refundAvailable = (c) => Math.max(0, -(c?.hist || []).reduce((n,h) => n + (h.type === 'debt' ? 1 : h.type === 'pay' ? -1 : 0) * Math.round(Number(h.amt) * 100),0));
  function refundAllowed() {
    const me=window.KiwiIdentity?.state, slug=window.KiwiCloudDoc?.currentSlug?.();
    return !!(window.KiwiEnv?.isReal?.() && me?.authenticated && !me.operator && !me.scoped && slug && me.stores?.some((s)=>s.merchant===slug));
  }
  async function refundAdvance(clientId, amountCents, id) {
    if (!refundAllowed()) throw new Error('owner-required');
    const merchant=window.KiwiCloudDoc.currentSlug();
    const c=(tillDoc('epicerie')?.carnet || []).find((c)=>c.id===clientId);
    if (!c || !Number.isSafeInteger(amountCents) || amountCents<1 || amountCents>refundAvailable(c)) throw new Error('refund-exceeds-advance');
    /* Bounded transport. A timeout, a dropped connection or a 2xx whose body cannot be read leaves the commit UNCERTAIN:
       the same operation id is kept, so retrying cannot pay twice. A refresh failure afterwards is a different, harmless case. */
    let response, result;
    try {
      response=await (await import('./request-deadline.mjs')).deadlineFetch('/api/store',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({merchant,feature:'verticalops',action:'credit-book-refund',clientId,id,amountCents,method:'transfer'})},12000);
      result=await response.json();
    } catch (_) {
      if (response && !response.ok) result={}; else throw Object.assign(new Error('refund-uncertain'),{uncertain:true});
    }
    let refreshed=true;
    try { await Promise.race([window.KiwiCloudDoc.pullAll(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('refresh-timeout')),8000))]); } catch (_) { refreshed=false; /* Refresh cannot change the committed money result. */ }
    if (!response.ok) throw Object.assign(new Error(result.error || 'refund-failed'),{availableCents:result.availableCents});
    return Object.assign({},result,refreshed?{}:{refreshed:false});
  }
  function refundModal(clientId) {
    if (!refundAllowed() || !window.Kiwi?.modal) return;
    const c=(tillDoc('epicerie')?.carnet || []).find((c)=>c.id===clientId);
    if (!c) return;
    let available=refundAvailable(c), pending=false;
    // Keep the operation id across network retries; a lost reply must not pay twice.
    const id='credit-refund-'+crypto.randomUUID();
    const m=window.Kiwi.modal({title:pick(REFUND.action),width:450,body:`<form data-tw-refund-form class="tw-form"><p>${esc(c.name || c.id)}</p><p>${esc(pick(REFUND.note))}</p><p data-refund-available>${esc(pick(REFUND.available))} : ${esc(mad(available/100))}</p><div class="tw-field full"><label for="tw-refund-amount">${esc(pick(REFUND.amount))}</label><input id="tw-refund-amount" type="number" min="0.01" step="0.01" max="${available/100}" required value="${available/100}"></div><p role="alert" data-refund-error></p><div class="tw-modal-actions"><button type="button" class="tw-cancel" data-refund-cancel>${esc(pick(UI.cancel))}</button><button type="submit" class="tw-save">${esc(pick(REFUND.confirm))}</button></div></form>`});
    const form=m.el.querySelector('form'),input=form.querySelector('input'),button=form.querySelector('[type=submit]'),error=form.querySelector('[role=alert]');
    form.noValidate=true;
    form.querySelector('[data-refund-cancel]').onclick=()=>{if(!pending)m.close();};
    form.onsubmit=async(e)=>{
      e.preventDefault();if(pending)return;
      const raw=Number(input.value)*100, amount=Math.round(raw);
      if(!Number.isSafeInteger(amount)||amount<1||Math.abs(raw-amount)>1e-6||amount>available){error.textContent=pick(REFUND.cap);return;}
      pending=true;button.disabled=true;input.disabled=true;error.textContent='';
      try {const out=await refundAdvance(clientId,amount,id);m.close();render('credit');window.Kiwi.toast?.(pick(out.refreshed===false?REFUND.stale:REFUND.done),{type:out.refreshed===false?'warning':'success'});}
      catch(err){
        if(Number.isSafeInteger(err.availableCents)){available=err.availableCents;input.max=available/100;form.querySelector('[data-refund-available]').textContent=pick(REFUND.available)+' : '+mad(available/100);}
        error.textContent=pick(err.message==='refund-exceeds-advance'?REFUND.cap:err.uncertain?REFUND.uncertain:REFUND.error);
      } finally {pending=false;button.disabled=false;input.disabled=false;}
    };
  }
  function oldestOpenDebt(c) {
    let cover = (c.hist || []).filter((h) => h && h.type === 'pay').reduce((n, h) => n + (+h.amt || 0), 0);
    const debts = (c.hist || []).filter((h) => h && h.type === 'debt').slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    for (const h of debts) { if (cover >= (+h.amt || 0)) { cover -= (+h.amt || 0); continue; } return h.at; }
    return null;
  }
  const evTotal = (ev) => (ev.tranches || []).reduce((n, t) => n + (+t.amount || 0), 0);
  const evPaid = (ev) => (ev.tranches || []).reduce((n, t) => n + (t.paid ? (+t.amount || 0) : 0), 0);
  function tillCards(cfg) {
    const key = cfg.trade + ':' + cfg.nav;
    const out = [];
    if (cfg.trade === 'traiteur') {
      const evs = (tillDoc('traiteur')?.events || []).filter((e) => e && e.id);
      const label = { devis:TILL.quote, confirme:TILL.confirmed, acompte:TILL.partial, livre:TILL.delivered };
      if (cfg.nav === 'quotes') {
        evs.filter((e) => e.status === 'devis').forEach((e) => out.push({ title:(e.devisRef ? e.devisRef + ' · ' : '') + (e.name || e.client || e.id), status:pick(TILL.quote), meta:[[TILL.client, e.client],[TILL.date, when(e.date, true)],[TILL.total, mad(evTotal(e))],[TILL.guests, e.guests]] }));
      } else if (cfg.nav === 'deposits') {
        evs.filter((e) => e.status === 'confirme' || e.status === 'acompte').forEach((e) => {
          const nx = (e.tranches || []).find((t) => !t.paid), late = !!(nx && nx.due && new Date(nx.due).getTime() < Date.now() - 864e5);
          out.push({ title:e.name || e.client || e.id, status:pick(label[e.status] || TILL.confirmed), alert:late ? pick(TILL.late) : '',
            meta:[[TILL.received, mad(evPaid(e))],[TILL.left, mad(Math.max(0, evTotal(e) - evPaid(e)))],[TILL.next, nx ? ((nx.pct ? nx.pct + ' % ' : '') + (nx.due ? when(nx.due) : '') + ' · ' + mad(nx.amount)) : '']] });
        });
      } else if (cfg.nav === 'tables') {
        evs.filter((e) => e.status !== 'devis').sort((a, b) => new Date(a.date) - new Date(b.date)).forEach((e) => out.push({ title:e.name || e.client || e.id, status:pick(label[e.status] || TILL.confirmed), meta:[[TILL.date, when(e.date, true)],[TILL.guests, e.guests],[TILL.place, e.lieu],[TILL.client, e.client]] }));
      }
    } else if (cfg.trade === 'pizzeria') {
      const d = tillDoc('pizzeria'), orders = (d?.orders || []).filter((o) => o && o.id);
      const cust = (o) => { const c = (d?.customers || []).find((x) => x && x.id === o.custId); return (c && c.name) || o.guest || ''; };
      const total = (o) => (o.lines || []).reduce((n, l) => n + (+l.unit || 0) * (+l.qty || 0), 0) + (o.mode === 'livraison' ? (+(o.zoneSnap && o.zoneSnap.fee) || 0) : 0);
      if (cfg.nav === 'delivery') {
        orders.filter((o) => o.mode === 'livraison').sort((a, b) => (+b.createdAt || 0) - (+a.createdAt || 0)).forEach((o) => {
          const cooked = (o.jobs || []).every((j) => j.status === 'prete');
          const st = o.delivery && o.delivery.deliveredAt ? TILL.done : o.delivery && o.delivery.departedAt ? TILL.onRoad : cooked ? TILL.ready : TILL.cooking;
          out.push({ title:o.id, status:pick(st), meta:[[TILL.client, cust(o)],[TILL.zone, o.zoneSnap && o.zoneSnap.label],[TILL.address, o.address],[TILL.total, mad(total(o)) + ' · ' + pick((o.pay && o.pay.paid >= total(o) - 0.005) ? TILL.paid : TILL.toPay)]] });
        });
      } else if (cfg.nav === 'kds') {
        orders.filter((o) => (o.jobs || []).some((j) => j.status !== 'prete')).sort((a, b) => (+a.createdAt || 0) - (+b.createdAt || 0)).forEach((o) => {
          const q = (o.jobs || []).filter((j) => j.status === 'file').length, f = (o.jobs || []).filter((j) => j.status === 'four').length;
          out.push({ title:o.id, status:pick(f ? TILL.baking : TILL.queued), meta:[[TILL.pizzas, (o.jobs || []).length],[TILL.queued, q],[TILL.baking, f],[TILL.date, when(o.createdAt, true)]] });
        });
      }
    } else if (cfg.trade === 'epicerie' && cfg.nav === 'credit') {
      const book = (tillDoc('epicerie')?.carnet || []).filter((c) => c && c.id && Array.isArray(c.hist));
      book.map((c) => ({ c, owed: Math.round(owedOf(c) * 100) / 100 })).filter((x) => Math.abs(x.owed) > 0.004 || x.c.hist.some((h)=>h.kind==='advance-refund')).sort((a, b) => b.owed - a.owed).forEach(({ c, owed }) => {
        const since = oldestOpenDebt(c);
        const pays = c.hist.filter((h) => h && h.type === 'pay').sort((a, b) => new Date(a.at) - new Date(b.at));
        const lp = pays[pays.length - 1];
        const stale = !!(since && new Date(since).getTime() < Date.now() - 30 * 864e5);
        out.push({ title:c.name || c.id, refundClient:c.id, refundable:refundAvailable(c), refunds:c.hist.filter((h)=>h.kind==='advance-refund'), status:pick(owed<0?REFUND.available:owed>0?TILL.owed:REFUND.history), alert:(c.creditAlerts || []).map(a => a.kind === 'debt-on-advance' ? pick(L('Dette refusée, client en avance', 'Debt refused, customer has an advance', 'دين مرفوض، للزبون تسبيق')) + ' · ' + mad(a.debtCents / 100) : pick(L('Soldé deux fois hors ligne', 'Settled twice offline', 'تم السداد مرتين دون اتصال')) + ' · ' + mad(a.advanceCents / 100) + ' ' + pick(L('en avance', 'advance', 'كتسبيق'))).join(' · ') + (c.creditAlertsMore > 0 ? ' · +' + c.creditAlertsMore + ' ' + pick(L('autres alertes non résolues', 'more unresolved alerts', 'تنبيهات أخرى غير محلولة')) : '') || (stale ? pick(TILL.stale) : ''), owed,
          meta:[[TILL.balance, mad(Math.abs(owed))],[TILL.since, when(since)],[TILL.lastPay, lp ? when(lp.at) + ' · ' + mad(lp.amt) : ''],[TILL.phone, c.phone]] });
      });
    } else if (cfg.trade === 'bakery') {
      const d = tillDoc('boulangerie');
      if (cfg.nav === 'tables') {
        (d?.cakes || []).filter((c) => c && c.id && c.status !== 'remis').sort((a, b) => new Date(a.retrait) - new Date(b.retrait)).forEach((c) => out.push({ title:c.id + ' · ' + (c.name || ''), status:pick(c.status === 'pret' ? TILL.ready : TILL.prep),
          meta:[[TILL.cake, [c.partsLabel, c.parfum].filter(Boolean).join(' · ')],[TILL.pickup, when(c.retrait, true)],[TILL.total, mad(c.price)],[TILL.balance, mad(Math.max(0, (+c.price || 0) - (+c.paid || 0)))]] }));
      } else if (cfg.nav === 'kds') {
        const names = {}; (d?.catalog || []).forEach((cat) => (cat.items || []).forEach((p) => { names[p.id] = p.label; }));
        (d?.batches || []).filter((b) => b && b.id).sort((a, b) => String(a.time).localeCompare(String(b.time))).forEach((b) => out.push({ title:(b.qty || '') + ' × ' + (names[b.prod] || b.prod), status:pick(b.status === 'sortie' ? TILL.batchOut : b.status === 'four' ? TILL.batchOven : TILL.batchPlanned), meta:[[TILL.time, b.time + (b.out ? ' → ' + b.out : '')]] }));
      } else if (cfg.nav === 'waste' && d?.don) {
        out.push({ title:pick(TILL.donation), status:pick(TILL.done), meta:[[TILL.beneficiary, d.don.assoc],[TILL.pieces, d.don.pieces],[TILL.date, when(d.don.at, true)]] });
      }
    }
    return out;
  }
  function tillSection(cfg, cards) {
    cards = cards || tillCards(cfg);
    if (!cards.length) return '';
    const owed = cards.reduce((n, c) => n + Math.max(0, +c.owed || 0), 0);
    const note=cfg.nav==='credit'?REFUND.hint:TILL.hint;
    const hint = owed ? cards.filter((c)=>c.owed>0).length + ' · ' + mad(owed) + ' ' + pick(TILL.owedTotal) + ' · ' + pick(note) : pick(note);
    /* Une colonne par fait que la caisse donne, dans l'ordre où elle les donne ; la colonne d'un montant porte le chiffre en gras. */
    const labels = [];
    cards.forEach((c) => c.meta.filter((m) => m[1] !== '' && m[1] != null).forEach((m) => { const t = pick(m[0]); if (!labels.includes(t)) labels.push(t); }));
    const val = (c, t) => { const m = c.meta.find((x) => pick(x[0]) === t); return m && m[1] !== '' && m[1] != null ? String(m[1]) : ''; };
    const money1 = labels.find((t) => { const vs = cards.map((c) => val(c, t)).filter(Boolean); return vs.length && vs.every((x) => MONEY_CELL.test(x)); });
    const refundable = cards.some((c) => c.refundable > 0 && refundAllowed());
    const head = `<tr><th>${esc(pick(TILL.name))}</th><th>${esc(pick(UI.status))}</th>${labels.map((t) => `<th${t === money1 ? ' class="k"' : ''}>${esc(t)}</th>`).join('')}${refundable ? `<th><span class="tw-sr">${esc(pick(PG.actions))}</span></th>` : ''}</tr>`;
    const body = cards.map((c) => `<tr${c.refundClient ? ` data-tw-client="${esc(c.refundClient)}" tabindex="-1"` : ''}><td data-l="${esc(pick(TILL.name))}">${esc(c.title)}${c.refunds?.length ? c.refunds.map((h) => `<small>${esc(pick(REFUND.history))} · ${esc(when(h.at, true))} · ${esc(mad(h.amt))}</small>`).join('') : ''}</td>`
      + `<td>${badge(c.alert ? 'warn' : 'neutral', c.status)}${c.alert ? badge('bad', c.alert) : ''}</td>`
      + labels.map((t) => { const x = val(c, t); return `<td data-l="${esc(t)}"${t === money1 ? ' class="k"' : x ? '' : ' class="z"'}>${esc(x)}</td>`; }).join('')
      + (refundable ? `<td class="tw-act">${c.refundable > 0 && refundAllowed() ? `<button type="button" class="kb sm" data-tw-refund="${esc(c.refundClient)}">${esc(pick(REFUND.action))}</button>` : ''}</td>` : '') + '</tr>').join('');
    return `<section class="kpg-card tw-till" data-zone="content" aria-label="${esc(pick(TILL.title))}"><header class="kpg-card-head"><h2>${esc(pick(TILL.title))}</h2><span>${esc(hint)}</span></header><table class="kpg-rows tw-rows"><thead>${head}</thead><tbody>${body}</tbody></table></section>`;
  }
  function render(nav) {
    const cfg=config(nav); if (!cfg || !window.Kiwi?.appPage) return false;
    openPage=cfg; bindCloud();
    const active=rows(nav),sc=schema(cfg),sum=sc?window.KiwiTradeSchema.summary(sc,active):{active:active.length,alerts:0,balance:0};
    /* « Aujourd'hui » = la journée commerciale (coupure à 5 h, fuseau du commerce) ; un
       remboursement n'est pas une vente du jour. */
    const win=businessWindow();
    const sales=currentSales().filter((s)=>{ const ts=+s.ts||0; return ts>=win.from && ts<win.to && String(s.kind||'')!=='refund'; });
    const revenue=sales.reduce((n,s)=>n+(+s.amount||0),0);
    /* Les ardoises de la caisse comptent dans le résumé : « Solde 0 » au-dessus
       de quatre clients qui doivent 545 MAD, c'était le résumé qui mentait. */
    const tc=tillCards(cfg),owedCards=tc.filter((c)=>+c.owed>0);
    if(owedCards.length){sum.active+=owedCards.length;sum.alerts+=owedCards.filter((c)=>c.alert).length;sum.balance=(+sum.balance||0)+owedCards.reduce((n,c)=>n+c.owed,0);}
    const till=tillSection(cfg,tc);
    const last=Math.max(0,statusList(cfg).length-1),finished=active.filter((r)=>(+r.status||0)>=last).length;
    const addBtn=(cls)=>`<button data-activation=write class="kb ${cls}" type="button" data-tw-add aria-label="${esc(pick(PG.add(cfg.noun)))}">${ic('add')}${esc(pick(UI.add))}</button>`;
    const money=(n)=>{const v=Math.round((+n||0)*100)/100,frac=Math.abs(v-Math.round(v))>0.004;return num(v,frac?2:0);};
    const unit=`<span class="u">${esc(pick(UI.currency))}</span>`;
    const third=sum.balance?`<div class="kx-kpi"><div class="l">${esc(pick(UI.balance))}</div><div class="v">${money(sum.balance)} ${unit}</div></div>`
      :`<div class="kx-kpi"><div class="l">${esc(pick(UI.sales))}</div><div class="v">${money(revenue)} ${unit}</div><div class="d">${esc(pick(PG.todayCount(sales.length)))}</div></div>`;
    const figures=`<div class="kx-kpi-strip cols-3" data-zone="figures"><div class="kx-kpi"><div class="l">${esc(pick(UI.active))}</div><div class="v">${num(sum.active)}</div>${finished?`<div class="d">${esc(pick(PG.done(finished)))}</div>`:''}</div><div class="kx-kpi${sum.alerts?' warn':''}"><div class="l">${esc(pick(UI.alerts))}</div><div class="v">${num(sum.alerts)}</div></div>${third}</div>`;
    const empty=!active.length&&!till;
    const list=active.length?`<section class="kpg-card" data-zone="content">${till?`<header class="kpg-card-head"><h2>${esc(pick(PG.records))}</h2></header>`:''}${recordsTable(cfg,active)}</section>`:'';
    const board=empty?`<div class="kx-empty" data-zone="content"><span class="ico">${ic('inbox')}</span><h3>${esc(pick(UI.emptyTitle))}</h3><p>${esc(pick(UI.emptyHint))}</p>${addBtn('atlas')}</div>`:till+list;
    const body=`<div data-tw-page="${esc(nav)}">${empty?'':figures}${board}</div>`;
    const facts=[venue().name||'',active.length?pick(PG.sheets(active.length)):''].filter(Boolean).join(' · ');
    const out=window.Kiwi.appPage(nav,{title:pick(cfg.title),subtitle:facts,actions:empty?'':addBtn('atlas'),body});
    const host=out?.el || document.querySelector('[data-tw-page]');
    wire(host,cfg); if(nav==='credit')focusCredit(host); return true;
  }
  /* « Rembourser l'avance » sur l'alerte de la caisse ouvre dashboard.html#/credit?c=<client> :
     la fiche de CE client, et son remboursement avec l'avance exacte, pas la liste entière.
     Gardé jusqu'à ce que la fiche existe (le carnet arrive parfois après la page). */
  const creditTarget=()=>{try{const m=/^#\/credit\?(.*)$/.exec(location.hash||'');return m?(new URLSearchParams(m[1]).get('c')||''):'';}catch(_){return '';}};
  let focusClient=creditTarget();
  window.addEventListener('hashchange',()=>{const id=creditTarget();if(id){focusClient=id;if(openPage?.nav==='credit')render('credit');}});
  function focusCredit(host){
    if(!focusClient||!host)return;
    const card=[...host.querySelectorAll('[data-tw-client]')].find((n)=>n.dataset.twClient===focusClient);
    if(!card)return;
    const id=focusClient;focusClient='';
    card.classList.add('tw-focus');card.setAttribute('aria-current','true');
    try{card.scrollIntoView({block:'center'});}catch(_){}
    if(card.querySelector('[data-tw-refund]'))refundModal(id);else card.focus?.();
  }
  function fieldControl(sc,f,r){let hint='';const v=r.values?.[f.id]??r[f.id]??f.default??'',id='tw-'+f.id,req=f.required?' required':'',full=f.full||f.type==='textarea'?' full':'',common=`id="${esc(id)}" name="${esc(f.id)}"${req}`;let control='';
    if(f.type==='textarea')control=`<textarea ${common} maxlength="${f.max||2400}">${esc(v)}</textarea>`;
    else if(f.type==='select'||f.type==='relation'||f.type==='product'){let options=f.type==='relation'?window.KiwiTradeSchema.relationOptions(sc,allRecords(),f):f.type==='product'?window.KiwiTradeSchema.productOptions():(f.values||[]);
      /* Un produit supprimé depuis ne disparaît pas de la fiche : on le dit au lieu de vider le champ. */
      if(f.type==='product'&&v&&!options.some((o)=>o.value===v))options=options.concat([{value:v,label:pick(UI.gone)}]);
      control=`<select ${common}><option value="">·</option>${options.map((o)=>`<option value="${esc(o.value)}"${String(v)===String(o.value)?' selected':''}>${esc(pick(o.label)||o.label)}</option>`).join('')}</select>`;
      if(f.type==='product'&&!options.length)hint=pick(UI.noProducts);}
    else if(f.type==='checkbox')control=`<input ${common} type="checkbox" value="1"${v===true||v==='true'||v==='yes'?' checked':''}>`;
    else control=`<input ${common} type="${f.type==='money'?'number':esc(f.type)}" value="${esc(v)}"${f.min!=null?` min="${f.min}"`:''}${f.max!=null?` max="${f.max}"`:''}${f.type==='money'||f.type==='number'?` step="${f.step||'0.01'}"`:''}${f.autocomplete?` autocomplete="${esc(f.autocomplete)}"`:''}>`;
    return `<div class="tw-field${full}"><label for="${esc(id)}">${esc(pick(f.label))}${f.required?' *':''}</label>${control}${hint?`<small class="tw-hint">${esc(hint)}</small>`:''}<small data-tw-error="${esc(f.id)}"></small></div>`;}
  /* Une prestation, un coach ou une fiche qu'on vient de créer commençait en
     « Brouillon » (l'index 0 de la liste) : la caisse ne vend que le statut
     « Actif », donc ce que le commerçant saisissait sans toucher à la liste
     n'arrivait jamais à la caisse. Un nouvel élément de catalogue démarre actif ;
     les autres tableaux (commandes, files) gardent leur première étape. */
  function defaultStatus(sc) { return sc && sc.stageKey === 'catalog' ? 1 : 0; }
  function modalForm(cfg, existing) {
    if (!window.Kiwi?.modal) return;
    const sc=schema(cfg),r=sc?window.KiwiTradeSchema.normalize(sc,existing||{}):(existing||{}),statuses=statusList(cfg);
    const m=window.Kiwi.modal({title:(existing?pick(UI.edit):pick(UI.add))+' '+pick(cfg.noun),width:620,body:`<form class="tw-form" data-tw-form>
      ${sc?sc.fields.map((f)=>fieldControl(sc,f,r)).join(''):`<div class="tw-field full"><label for="tw-title">${esc(pick(UI.name))}</label><input id="tw-title" name="title" required maxlength="140" value="${esc(r.title||'')}"></div>`}
      <div class="tw-field${cfg.date===false&&!cfg.money?' full':''}"><label for="tw-status">${esc(pick(UI.status))}</label><select id="tw-status" name="status">${statuses.map((s,i)=>`<option value="${i}"${(existing?(+r.status||0):defaultStatus(sc))===i?' selected':''}>${esc(pick(s))}</option>`).join('')}</select></div>
      <div class="tw-field full tw-modal-actions"><button class="tw-cancel" type="button" data-tw-cancel>${esc(pick(UI.cancel))}</button><button class="tw-save" type="submit">${esc(pick(UI.save))}</button></div></form>`});
    const form=m.el.querySelector('[data-tw-form]');
    m.el.querySelector('[data-tw-cancel]').onclick=()=>m.close();
    form.onsubmit=(e)=>{e.preventDefault();const fd=new FormData(form),now=Date.now(),base={...r,id:r.id||('tw-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,7)),status:+fd.get('status')||0,createdAt:r.createdAt||now,updatedAt:now,deletedAt:0};let record;if(sc){const values={};sc.fields.forEach((f)=>{values[f.id]=f.type==='checkbox'?form.elements[f.id]?.checked:fd.get(f.id);});const check=window.KiwiTradeSchema.validate(sc,{...base,values},rows(cfg.nav));form.querySelectorAll('[data-tw-error]').forEach((n)=>n.textContent='');if(!check.ok){Object.entries(check.errors).forEach(([id,code])=>{const n=[...form.querySelectorAll('[data-tw-error]')].find((el)=>el.dataset.twError===id);if(n)n.textContent=pick(code==='required'?UI.required:code==='unique'?UI.unique:UI.invalid);});return;}record={...check.record,id:base.id,status:base.status,createdAt:base.createdAt,updatedAt:now,deletedAt:0};}else{record={...base,title:String(fd.get('title')||'').trim()};if(!record.title)return;}saveRecord(cfg,record);m.close();window.Kiwi.toast?.(pick(UI.saved),{type:'success'});};
  }
  function confirmDelete(cfg,r) {
    const m=window.Kiwi.modal({title:pick(UI.deleteTitle),desc:esc(pick(UI.deleteHint)),width:450,body:`<div class="tw-modal-actions"><button class="tw-cancel" type="button" data-tw-cancel>${esc(pick(UI.cancel))}</button><button class="tw-save" type="button" data-tw-confirm>${esc(pick(UI.remove))}</button></div>`});
    m.el.querySelector('[data-tw-cancel]').onclick=()=>m.close();m.el.querySelector('[data-tw-confirm]').onclick=()=>{saveRecord(cfg,{...r,deletedAt:Date.now(),updatedAt:Date.now()});m.close();window.Kiwi.toast?.(pick(UI.deleted),{type:'success'});};
  }
  function wire(host,cfg) {
    if(!host||host.__twWired)return;host.__twWired=true;host.addEventListener('click',(e)=>{const refund=e.target.closest('[data-tw-refund]');if(refund)return refundModal(refund.dataset.twRefund);const add=e.target.closest('[data-tw-add]');if(add)return modalForm(cfg);const edit=e.target.closest('[data-tw-edit]');if(edit){const r=rows(cfg.nav).find((x)=>x.id===edit.dataset.twEdit);if(r)modalForm(cfg,r);return;}const del=e.target.closest('[data-tw-delete]');if(del){const r=rows(cfg.nav).find((x)=>x.id===del.dataset.twDelete);if(r)confirmDelete(cfg,r);return;}const next=e.target.closest('[data-tw-next]');if(next){const r=rows(cfg.nav).find((x)=>x.id===next.dataset.twNext);if(r){const max=statusList(cfg).length-1;saveRecord(cfg,{...r,status:Math.min(max,(+r.status||0)+1),updatedAt:Date.now()});}return;}});
  }
  function install() {
    const H=window.Kiwi?.handlers;if(!H)return;
    [...new Set(pages.map((p)=>p.nav))].forEach((nav)=>{const key='nav-'+nav,orig=H[key];if(orig?.__kiwiTradeWorkspace)return;const fn=function(){return sidebarPage(nav)?render(nav):(orig?orig.apply(this,arguments):undefined);};fn.__kiwiTradeWorkspace=true;fn.__kiwiTradeOriginal=orig;H[key]=fn;});
  }
  document.addEventListener('click',(e)=>{const a=e.target.closest?.('.sidebar a[data-nav]');if(!a)return;const nav=a.dataset.nav;if(!sidebarPage(nav))return;e.preventDefault();e.stopImmediatePropagation();render(nav);},true);
  window.addEventListener('load',()=>{setTimeout(()=>{bindCloud();install();},280);window.KiwiVenue?.subscribe?.(()=>{openPage=null;bindCloud();setTimeout(install,0);});window.KiwiSales?.subscribe?.(()=>{if(openPage&&document.querySelector('[data-tw-page]'))render(openPage.nav);});window.addEventListener('kiwi:langchange',()=>{if(openPage&&document.querySelector('[data-tw-page]'))render(openPage.nav);});});
  /* La caisse écrit son état dans `verticalops` : la planche ouverte se met à jour toute seule. */
  window.addEventListener('load',()=>{try{window.KiwiVerticalState?.store?.subscribe?.(()=>{if(openPage&&document.querySelector('[data-tw-page]'))render(openPage.nav);});}catch(_){}});
  window.KiwiTradeWorkspaces={pages,config,read,write,merge,render,rows,refundAvailable,refundAllowed,refundAdvance};
})();
