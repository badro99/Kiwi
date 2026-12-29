/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · CONNECTER UN CANAL EXTÉRIEUR — window.KiwiChannels
 * ---------------------------------------------------------------------------
 * Le bouton « Connecter » d'un agrégateur ne connectait rien : il remplaçait son
 * propre libellé par « Connecté » et affichait un toast de succès. Un clic, et
 * le commerçant croyait Glovo branché sur sa caisse — pour toujours, puisque
 * rien ne viendrait jamais le détromper.
 *
 * Ce module fait ce que ce bouton prétendait faire. Il demande au serveur une
 * clé (POST /api/channel/keys), montre au commerçant l'URL et le jeton à
 * remettre, et dit en toutes lettres ce qui manque encore pour que des
 * commandes arrivent vraiment.
 *
 * ── Ce que « connecté » veut dire, et ne veut pas dire ─────────────────────
 * La clé est réelle et fonctionne dès maintenant : n'importe quel système
 * capable de faire un POST HTTP (le connecteur d'un prestataire, un relais
 * Make / Zapier, un script de la boutique) dépose une commande qui devient un
 * ticket imprimable. Glovo, lui, n'utilise PAS cette clé : depuis le 19 nov.
 * 2026, Kiwi est intégrateur de l'API Partners de Glovo (un jeton pour toute
 * l'intégration, functions/api/channel/glovo/), et l'opérateur relie l'adresse
 * Glovo du magasin à son commerçant. L'écran le dit au lieu d'afficher une
 * pastille verte.
 *
 * API
 *   KiwiChannels.connect(channel, label)  → ouvre le panneau, renvoie Promise<bool>
 *   KiwiChannels.list()                   → Promise<[{id, channel, status, last_ts…}]>
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var LANG = function () { try { return localStorage.getItem('kiwiLang') || 'fr'; } catch (_) { return 'fr'; } };

  /* Ce qu'il reste à faire APRÈS avoir la clé, par canal. C'est la partie que le
   * commerçant ne peut pas deviner et que personne d'autre ne lui dira. */
  var NOTES = {
    glovo: {
      fr: 'Glovo se branche directement sur Kiwi : leurs commandes arrivent à la caisse comme un ticket en attente, et Kiwi leur dit quand la commande est acceptée puis prête. Pour l\'activer, écrivez au support Kiwi avec le nom de votre magasin sur Glovo · nous faisons le lien avec leur équipe. La clé ci-dessous ne sert pas pour Glovo ; elle reste utile pour un relais (Make, Zapier, votre propre script).',
      en: 'Glovo connects directly to Kiwi: their orders reach the till as a pending ticket, and Kiwi tells them when the order is accepted, then ready. To switch it on, write to Kiwi support with your store name on Glovo · we set up the link with their team. The key below is not used for Glovo; it stays useful for a relay (Make, Zapier, your own script).',
      ar: 'تتصل Glovo مباشرة بـ Kiwi: تصل طلباتها إلى الصندوق كتذكرة في الانتظار، وتُعلمها Kiwi عند قبول الطلب ثم عند جاهزيته. لتفعيل ذلك، راسل دعم Kiwi باسم متجرك على Glovo · ونتولى الربط مع فريقهم. المفتاح أدناه لا يُستعمل مع Glovo، ويبقى مفيدًا لوسيط مثل Make أو Zapier.',
    },
    yassir: {
      fr: 'Yassir Express ne publie pas d\'interface de caisse ouverte. Passez par votre gestionnaire de compte, ou reliez leur tableau de bord à cette adresse via un relais (Make, Zapier).',
      en: 'Yassir Express publishes no open POS interface. Go through your account manager, or link their dashboard to this address via a relay (Make, Zapier).',
      ar: 'لا تنشر Yassir Express واجهة صندوق مفتوحة. مرّ عبر مدير حسابك أو اربط لوحتهم بهذا العنوان عبر وسيط.',
    },
    /* Shopify ne permet de configurer QU'UNE URL, sans en-tête. C'est pour ça
     * que l'adresse ci-dessous porte l'identité dans son chemin et que
     * l'authentification passe par la signature HMAC que Shopify calcule.
     * Le relais (Make, Zapier) n'est donc plus nécessaire — il reste possible
     * via une clé « générique » pour qui en a déjà un qui tourne. */
    shopify: {
      fr: 'Shopify signe chaque commande qu\'il envoie. Kiwi vérifie cette signature : il faut donc lui confier la clé que Shopify affiche au moment où vous créez le webhook. Sans elle, l\'adresse ci-dessus refuse tout · y compris les vraies commandes.',
      en: 'Shopify signs every order it sends. Kiwi verifies that signature, so it needs the key Shopify shows you when you create the webhook. Without it the address above refuses everything · including genuine orders.',
      ar: 'يوقّع Shopify كل طلب يرسله. تتحقق Kiwi من هذا التوقيع، لذا تحتاج إلى المفتاح الذي يعرضه Shopify عند إنشاء الـ webhook. بدونه يرفض العنوان أعلاه كل شيء.',
    },
    generic: {
      fr: 'N\'importe quel système capable d\'un POST HTTP peut déposer une commande ici : un relais Make ou Zapier, un script, votre site. Le format attendu est décrit sous l\'adresse.',
      en: 'Any system that can make an HTTP POST can drop an order here: a Make or Zapier relay, a script, your website. The expected format is described under the address.',
      ar: 'أي نظام قادر على POST HTTP يمكنه إيداع طلب هنا: وسيط Make أو Zapier، أو سكربت، أو موقعك.',
    },
  };

  var T = {
    fr: {
      title: 'Connecter un canal', once: 'Cette clé ne sera plus jamais affichée. Copiez-la maintenant.',
      addr: 'Adresse à appeler', key: 'Clé secrète', copy: 'Copier', copied: 'Copié',
      what: 'Ce qui se passe ensuite', fmt: 'Format attendu',
      done: 'Clé créée', pending: 'En attente du prestataire',
      err: 'Impossible de créer la clé', errSub: 'Réessayez dans un instant.',
      hdr: 'Chaque commande reçue devient un ticket en attente à la caisse. Personne ne la met en cuisine à votre place : votre équipe l\'accepte, comme une commande au comptoir.',
      hook: 'Adresse du webhook', sig: 'Clé de signature Shopify',
      sigPh: 'Collez ici la clé affichée par Shopify',
      save: 'Enregistrer', saving: '…', savedT: 'Signature enregistrée',
      savedD: 'Les commandes de cette boutique seront acceptées.',
      saveErr: 'Enregistrement impossible', saveErrD: 'Vérifiez la clé et réessayez.',
      steps: 'Dans Shopify, en trois gestes',
      st1: 'Réglages → Notifications → Webhooks → « Créer un webhook ».',
      st2: 'Événement « Création de commande », format JSON, et collez l\'adresse ci-dessus.',
      st3: 'Shopify affiche alors une clé de signature : recopiez-la ici et enregistrez.',
    },
    en: {
      title: 'Connect a channel', once: 'This key will never be shown again. Copy it now.',
      addr: 'Address to call', key: 'Secret key', copy: 'Copy', copied: 'Copied',
      what: 'What happens next', fmt: 'Expected format',
      done: 'Key created', pending: 'Waiting on the provider',
      err: 'Could not create the key', errSub: 'Try again in a moment.',
      hdr: 'Every order received becomes a pending ticket at the till. Nobody sends it to the kitchen for you: your team accepts it, like a counter order.',
      hook: 'Webhook address', sig: 'Shopify signing key',
      sigPh: 'Paste the key Shopify shows you',
      save: 'Save', saving: '…', savedT: 'Signature saved',
      savedD: 'Orders from this shop will now be accepted.',
      saveErr: 'Could not save', saveErrD: 'Check the key and try again.',
      steps: 'In Shopify, in three steps',
      st1: 'Settings → Notifications → Webhooks → "Create webhook".',
      st2: 'Event "Order creation", JSON format, and paste the address above.',
      st3: 'Shopify then shows a signing key: copy it here and save.',
    },
    ar: {
      title: 'ربط قناة', once: 'لن يُعرض هذا المفتاح مرة أخرى. انسخه الآن.',
      addr: 'العنوان المطلوب', key: 'المفتاح السري', copy: 'نسخ', copied: 'تم النسخ',
      what: 'ما يحدث بعد ذلك', fmt: 'الصيغة المتوقعة',
      done: 'تم إنشاء المفتاح', pending: 'في انتظار المزوّد',
      err: 'تعذّر إنشاء المفتاح', errSub: 'أعد المحاولة بعد لحظات.',
      hdr: 'كل طلب يصل يصبح تذكرة في انتظار الصندوق. فريقك هو من يقبلها.',
      hook: 'عنوان الـ webhook', sig: 'مفتاح توقيع Shopify',
      sigPh: 'الصق هنا المفتاح الذي يعرضه Shopify',
      save: 'حفظ', saving: '…', savedT: 'تم حفظ التوقيع',
      savedD: 'ستُقبل طلبات هذا المتجر من الآن.',
      saveErr: 'تعذّر الحفظ', saveErrD: 'تحقّق من المفتاح وأعد المحاولة.',
      steps: 'في Shopify، بثلاث خطوات',
      st1: 'الإعدادات ← الإشعارات ← Webhooks ← «إنشاء webhook».',
      st2: 'الحدث «إنشاء طلب»، صيغة JSON، والصق العنوان أعلاه.',
      st3: 'يعرض Shopify عندئذٍ مفتاح توقيع: انسخه هنا واحفظه.',
    },
  };
  var str = function () { return T[LANG()] || T.fr; };
  var note = function (ch) { var n = NOTES[ch] || NOTES.generic; return n[LANG()] || n.fr; };

  var SAMPLE = '{\n  "ref": "GLV-4712",\n  "total": 240,\n  "customer": { "name": "…", "phone": "…", "address": "…" },\n  "lines": [ { "name": "Tajine kefta", "qty": 2, "unitPrice": 120 } ]\n}';

  var SHOP = {
    fr: {
      title: 'Connecter Shopify', intro: 'Reliez votre boutique une fois. Kiwi reste la source du stock et synchronise en arrière-plan.',
      domain: 'Adresse de la boutique', domainPh: 'ma-boutique.myshopify.com', authorize: 'Continuer vers Shopify',
      legacy: 'Les commandes Shopify arrivent déjà par l’ancien webhook. Connectez aussi l’inventaire pour synchroniser le stock.',
      connected: 'Boutique autorisée', location: 'Emplacement Shopify', inspect: 'Vérifier les articles',
      reauthorize: 'Réautoriser Shopify', disconnect: 'Déconnecter Shopify', off: 'Shopify déconnecté',
      confirmOff: 'Déconnecter la boutique {shop} de ce commerce ? Les produits et les ventes déjà dans Kiwi restent. La boutique Shopify pourra ensuite être reliée à un autre commerce.',
      mapTitle: 'Correspondances exactes', matched: 'liées', byBarcode: 'par code-barres', bySku: 'par SKU',
      unmatched: 'sans correspondance', ambiguous: 'ambiguës', activate: 'Activer et aligner le stock',
      shopifyOnly: 'sur Shopify uniquement', importable: 'importables', importTitle: 'Importer vers Kiwi',
      importSelected: 'Importer la sélection', selected: 'sélectionnés', imported: 'Import terminé', importedCount: 'article(s) importé(s)',
      importSearch: 'Rechercher un produit Shopify', importLimit: 'Maximum 100 articles par import.',
      importHint: 'Les articles importés restent inactifs dans Kiwi jusqu’à ce que vous confirmiez leur prix en MAD.',
      guideTitle: 'Comment connecter cette boutique',
      guideSteps: ['Saisissez le domaine .myshopify.com et autorisez Kiwi dans Shopify.', 'Choisissez l’emplacement Shopify qui correspond à cette boutique Kiwi.', 'Vérifiez les correspondances exactes par code-barres ou SKU.', 'Importez uniquement les produits voulus, puis confirmez leurs prix en MAD.', 'Activez la synchronisation : les quantités Kiwi remplacent alors celles des variantes liées.'],
      featuresTitle: 'Fonctions incluses',
      features: ['Les commandes Shopify en MAD arrivent à valider dans Kiwi et le stock est déduit une seule fois.', 'Stock Kiwi envoyé à Shopify après une vente ou correction locale.', 'Détection des modifications de stock faites directement dans Shopify.', 'File de reprise automatique en cas d’erreur Shopify.', 'Jetons chiffrés côté serveur ; aucun secret envoyé au navigateur.'],
      setupTitle: 'Produits importés à terminer', priceMAD: 'Prix de vente MAD', setupMeta: 'variantes · stock',
      configureSelected: 'Enregistrer les prix et activer', configured: 'Produits activés', invalidPrice: 'Saisissez un prix MAD supérieur à zéro pour chaque produit sélectionné.',
      finishSetup: 'Terminez les prix MAD des produits importés avant d’activer la synchronisation.',
      noLinks: 'Aucun produit n’est lié. Importez un produit ou ajoutez le même code-barres/SKU dans Kiwi avant d’activer la synchronisation.',
      acknowledge: 'Je comprends que Kiwi remplacera les quantités Shopify des variantes liées.',
      reconcileConfirm: 'Remplacer maintenant les quantités Shopify liées par les quantités Kiwi ?', reconcileBody: '{n} variantes liées prendront la quantité de Kiwi dans Shopify, dont {d} modifiées dans Shopify depuis la dernière synchronisation. Les ventes en ligne ne bougent pas.', reconcileOk: 'Remplacer dans Shopify', reconcileNo: 'Annuler', connectedNoLinks: 'Shopify connecté · aucun produit lié',
      linkedVariants: 'variantes liées', lastSync: 'dernière synchro', neverSynced: 'aucune synchro terminée',
      missingIdentifier: 'Ajoutez un SKU ou un code-barres dans Shopify', duplicateIdentifier: 'SKU ou code-barres dupliqué', identifierUsed: 'Identifiant déjà utilisé dans Kiwi',
      activateWarn: 'Shopify prendra les quantités Kiwi pour les variantes liées. Les lignes sans correspondance ne seront pas modifiées.',
      active: 'Synchronisation active', pending: 'en attente', failed: 'en erreur', drift: 'écarts détectés', missing: 'introuvables sur Shopify',
      replay: 'Rattraper les commandes en ligne', replayNone: 'Aucune commande en ligne à rattraper.',
      replayAsk: 'Commandes en ligne depuis la connexion : {o}. Kiwi retirera {p} pièce(s) de son stock ({l} ligne(s)). Déjà comptées à l’inventaire : {c}. Sans correspondance : {u}. Déficit enregistré au journal : {s} pièce(s). Le stock vendable reste à zéro. Faites un comptage physique pour résoudre l’écart. Appliquer ?',
      replayDone: '{p} pièce(s) retirée(s) du stock Kiwi. Réconciliez ensuite pour aligner Shopify.', replayRows: { o: 'Commandes en ligne depuis la connexion', p: 'Pièces à retirer du stock Kiwi', l: 'Lignes de commande', c: 'Déjà comptées à l’inventaire', u: 'Sans correspondance', s: 'Déficit enregistré au journal (pièces)' }, replayNote: 'Le stock vendable reste à zéro. Faites un comptage physique pour résoudre l’écart.', replayOk: 'Retirer du stock Kiwi', replayGot: 'Compris',
      reconcile: 'Réconcilier maintenant', retry: 'Réessayer', refresh: 'Actualiser les correspondances',
      working: 'Connexion en cours…', error: 'Connexion Shopify impossible', timeout: 'Shopify ne répond pas. Réessayez dans un instant.', invalid: 'Vérifiez le domaine et réessayez.',
      oauthFail: 'Shopify n’a pas terminé l’autorisation. Réessayez depuis Kiwi.', done: 'Shopify est connecté. Choisissez maintenant l’emplacement à synchroniser.',
    },
    en: {
      title: 'Connect Shopify', intro: 'Link the store once. Kiwi remains the stock authority and synchronizes in the background.',
      domain: 'Store address', domainPh: 'my-store.myshopify.com', authorize: 'Continue to Shopify',
      legacy: 'Shopify orders already arrive through the legacy webhook. Connect inventory as well to synchronize stock.',
      connected: 'Authorized store', location: 'Shopify location', inspect: 'Check products',
      reauthorize: 'Reauthorize Shopify', disconnect: 'Disconnect Shopify', off: 'Shopify disconnected',
      confirmOff: 'Disconnect the shop {shop} from this business? Products and sales already in Kiwi stay. The Shopify shop can then be connected to another business.',
      mapTitle: 'Exact matches', matched: 'linked', byBarcode: 'by barcode', bySku: 'by SKU',
      unmatched: 'unmatched', ambiguous: 'ambiguous', activate: 'Activate and align inventory',
      shopifyOnly: 'Shopify only', importable: 'importable', importTitle: 'Import into Kiwi',
      importSelected: 'Import selected', selected: 'selected', imported: 'Import complete', importedCount: 'product(s) imported',
      importSearch: 'Search Shopify products', importLimit: 'Maximum 100 products per import.',
      importHint: 'Imported products remain inactive in Kiwi until you confirm their price in MAD.',
      guideTitle: 'How to connect this boutique',
      guideSteps: ['Enter the .myshopify.com domain and authorize Kiwi in Shopify.', 'Choose the Shopify location that represents this Kiwi boutique.', 'Review exact barcode or SKU matches.', 'Import only the products you want, then confirm their selling prices in MAD.', 'Activate synchronization: Kiwi quantities then replace the linked Shopify variant quantities.'],
      featuresTitle: 'Included features',
      features: ['MAD Shopify orders arrive in Kiwi for approval and reduce stock exactly once.', 'Kiwi stock is sent to Shopify after a local sale or correction.', 'Direct Shopify inventory edits are detected as drift.', 'A durable retry queue handles temporary Shopify failures.', 'Tokens are encrypted server-side; no secret is returned to the browser.'],
      setupTitle: 'Imported products to finish', priceMAD: 'Selling price MAD', setupMeta: 'variants · stock',
      configureSelected: 'Save prices and activate', configured: 'Products activated', invalidPrice: 'Enter a MAD price above zero for every selected product.',
      finishSetup: 'Finish the MAD prices for imported products before activating synchronization.',
      noLinks: 'No product is linked. Import a product or add the same barcode/SKU in Kiwi before activating synchronization.',
      acknowledge: 'I understand that Kiwi will replace Shopify quantities for linked variants.',
      reconcileConfirm: 'Replace linked Shopify quantities with Kiwi quantities now?', reconcileBody: '{n} linked variants will take the Kiwi quantity in Shopify, {d} of them edited in Shopify since the last sync. Online sales are not touched.', reconcileOk: 'Replace in Shopify', reconcileNo: 'Cancel', connectedNoLinks: 'Shopify connected · no products linked',
      linkedVariants: 'linked variants', lastSync: 'last sync', neverSynced: 'no completed sync yet',
      missingIdentifier: 'Add a SKU or barcode in Shopify', duplicateIdentifier: 'Duplicate SKU or barcode', identifierUsed: 'Identifier already used in Kiwi',
      activateWarn: 'Shopify will use Kiwi quantities for linked variants. Unmatched rows will not be changed.',
      active: 'Sync active', pending: 'pending', failed: 'failed', drift: 'drift detected', missing: 'no longer on Shopify',
      replay: 'Catch up online orders', replayNone: 'No online order to catch up.',
      replayAsk: 'Online orders since connection: {o}. Kiwi will remove {p} piece(s) from its stock ({l} line(s)). Already counted in a stock count: {c}. Without a match: {u}. Deficit recorded in the ledger: {s} piece(s). Sellable stock stays at zero. Perform a physical count to resolve the difference. Apply?',
      replayDone: '{p} piece(s) removed from Kiwi stock. Reconcile next to align Shopify.', replayRows: { o: 'Online orders since connection', p: 'Pieces to remove from Kiwi stock', l: 'Order lines', c: 'Already counted in a stock count', u: 'Without a match', s: 'Deficit recorded in the ledger (pieces)' }, replayNote: 'Sellable stock stays at zero. Perform a physical count to resolve the difference.', replayOk: 'Remove from Kiwi stock', replayGot: 'Got it',
      reconcile: 'Reconcile now', retry: 'Retry', refresh: 'Refresh matches',
      working: 'Connecting…', error: 'Could not connect Shopify', timeout: 'Shopify is not responding. Try again in a moment.', invalid: 'Check the store domain and try again.',
      oauthFail: 'Shopify did not complete authorization. Try again from Kiwi.', done: 'Shopify is connected. Now choose the location to synchronize.',
    },
    ar: {
      title: 'ربط Shopify', intro: 'اربط المتجر مرة واحدة. يبقى Kiwi مصدر المخزون وتتم المزامنة في الخلفية.',
      domain: 'عنوان المتجر', domainPh: 'my-store.myshopify.com', authorize: 'المتابعة إلى Shopify',
      legacy: 'تصل طلبات Shopify عبر الربط القديم. اربط المخزون أيضًا لمزامنة الكميات.',
      connected: 'المتجر المصرح', location: 'موقع Shopify', inspect: 'فحص المنتجات',
      reauthorize: 'إعادة تفويض Shopify', disconnect: 'فصل Shopify', off: 'تم فصل Shopify',
      confirmOff: 'فصل متجر {shop} عن هذا المحل؟ المنتجات والمبيعات المسجلة في Kiwi تبقى كما هي، ويمكن بعدها ربط متجر Shopify بمحل آخر.',
      mapTitle: 'المطابقات الدقيقة', matched: 'مرتبطة', byBarcode: 'بالباركود', bySku: 'برمز SKU',
      unmatched: 'غير متطابقة', ambiguous: 'ملتبسة', activate: 'تفعيل ومطابقة المخزون',
      shopifyOnly: 'في Shopify فقط', importable: 'قابلة للاستيراد', importTitle: 'الاستيراد إلى Kiwi',
      importSelected: 'استيراد المحدد', selected: 'محدد', imported: 'اكتمل الاستيراد', importedCount: 'منتج مستورد',
      importSearch: 'البحث في منتجات Shopify', importLimit: 'الحد الأقصى 100 منتج لكل عملية استيراد.',
      importHint: 'تبقى المنتجات المستوردة غير نشطة في Kiwi حتى تأكيد سعرها بالدرهم.',
      guideTitle: 'كيفية ربط هذا المتجر',
      guideSteps: ['أدخل نطاق .myshopify.com وامنح Kiwi الإذن داخل Shopify.', 'اختر موقع Shopify الذي يمثل متجر Kiwi هذا.', 'راجع المطابقات الدقيقة بواسطة الباركود أو SKU.', 'استورد المنتجات المطلوبة فقط ثم أكد أسعار البيع بالدرهم.', 'فعّل المزامنة: بعدها تستبدل كميات Kiwi كميات متغيرات Shopify المرتبطة.'],
      featuresTitle: 'الميزات المتضمنة',
      features: ['تصل طلبات Shopify بالدرهم إلى Kiwi للموافقة ويُخصم المخزون مرة واحدة فقط.', 'تُرسل كميات Kiwi إلى Shopify بعد البيع أو التصحيح المحلي.', 'يتم اكتشاف تعديلات المخزون المباشرة داخل Shopify.', 'قائمة إعادة محاولة دائمة تعالج أعطال Shopify المؤقتة.', 'الرموز مشفرة على الخادم ولا يُرسل أي سر إلى المتصفح.'],
      setupTitle: 'منتجات مستوردة تحتاج الإكمال', priceMAD: 'سعر البيع بالدرهم', setupMeta: 'متغيرات · المخزون',
      configureSelected: 'حفظ الأسعار والتفعيل', configured: 'تم تفعيل المنتجات', invalidPrice: 'أدخل سعراً بالدرهم أكبر من صفر لكل منتج محدد.',
      finishSetup: 'أكمل أسعار المنتجات المستوردة بالدرهم قبل تفعيل المزامنة.',
      noLinks: 'لا يوجد منتج مرتبط. استورد منتجاً أو أضف نفس الباركود/SKU في Kiwi قبل تفعيل المزامنة.',
      acknowledge: 'أفهم أن Kiwi سيستبدل كميات Shopify للمتغيرات المرتبطة.',
      reconcileConfirm: 'هل تريد استبدال كميات Shopify المرتبطة بكميات Kiwi الآن؟', reconcileBody: 'ستأخذ {n} من المتغيرات المرتبطة كمية Kiwi في Shopify، منها {d} عُدّلت في Shopify منذ آخر مزامنة. المبيعات عبر الإنترنت لا تتغير.', reconcileOk: 'استبدال في Shopify', reconcileNo: 'إلغاء', connectedNoLinks: 'Shopify متصل · لا توجد منتجات مرتبطة',
      linkedVariants: 'متغيرات مرتبطة', lastSync: 'آخر مزامنة', neverSynced: 'لا توجد مزامنة مكتملة بعد',
      missingIdentifier: 'أضف SKU أو باركود في Shopify', duplicateIdentifier: 'SKU أو باركود مكرر', identifierUsed: 'المعرّف مستخدم بالفعل في Kiwi',
      activateWarn: 'ستستخدم Shopify كميات Kiwi للمتغيرات المرتبطة. لن تتغير الأسطر غير المتطابقة.',
      active: 'المزامنة نشطة', pending: 'قيد الانتظار', failed: 'أخطاء', drift: 'اختلافات مكتشفة', missing: 'غير موجودة على Shopify',
      replay: 'استدراك الطلبات الإلكترونية', replayNone: 'لا توجد طلبات إلكترونية لاستدراكها.',
      replayAsk: 'الطلبات الإلكترونية منذ الربط: {o}. سيخصم Kiwi {p} قطعة من مخزونه ({l} سطر). محسوبة سابقًا في جرد: {c}. بلا مطابقة: {u}. العجز المسجل في السجل: {s} قطعة. يبقى المخزون القابل للبيع صفراً. قم بجرد فعلي لتسوية الفرق. هل تريد التطبيق؟',
      replayDone: 'تم خصم {p} قطعة من مخزون Kiwi. قم بالمطابقة بعد ذلك لمواءمة Shopify.', replayRows: { o: 'الطلبات الإلكترونية منذ الربط', p: 'القطع التي ستُخصم من مخزون Kiwi', l: 'أسطر الطلبات', c: 'محسوبة سابقًا في جرد', u: 'بلا مطابقة', s: 'العجز المسجل في السجل (قطع)' }, replayNote: 'يبقى المخزون القابل للبيع صفراً. قم بجرد فعلي لتسوية الفرق.', replayOk: 'الخصم من مخزون Kiwi', replayGot: 'فهمت',
      reconcile: 'مطابقة الآن', retry: 'إعادة المحاولة', refresh: 'تحديث المطابقات',
      working: 'جارٍ الربط…', error: 'تعذر ربط Shopify', timeout: 'Shopify لا يستجيب. حاول مجددًا بعد لحظة.', invalid: 'تحقق من عنوان المتجر وحاول مجددًا.',
      oauthFail: 'لم تكتمل موافقة Shopify. حاول مجددًا من Kiwi.', done: 'تم ربط Shopify. اختر الآن الموقع المراد مزامنته.',
    },
  };

  function toast(m, o) { try { window.Kiwi && window.Kiwi.toast && window.Kiwi.toast(m, o); } catch (_) {} }

  function shopStr() { return SHOP[LANG()] || SHOP.fr; }
  function shopError(message) {
    var s = shopStr(), code = String(message || '');
    if (code === 'no-linked-variants') return s.noLinks;
    if (code === 'setup-required') return s.finishSetup;
    if (code === 'setup-price-invalid') return s.invalidPrice;
    if (code === 'request-timeout') return s.timeout;
    /* Un message déjà traduit passe ; un code inconnu ou un détail serveur
       (souvent en français) ne s'affiche jamais brut. */
    if (!code) return s.invalid;
    return Object.keys(s).some(function (k) { return s[k] === code; }) ? code : s.error;
  }
  /* Chaque appel du panneau a un délai, en-têtes et corps : un réseau muet ne
     fige plus le panneau. Pas de repli sur un fetch nu si le module manque. */
  /* Vue opérateur (?op=1&merchant=…) : le commerce à l'écran, dit à chaque requête
     Shopify. Sans lui le serveur retombait sur la session du compte connecté : la
     console ouverte sur CHICTRATEC SL montrait la connexion d'Amira Boutique et y
     aurait importé (24 nov. 2026). Vide hors vue opérateur : rien ne change. */
  function shopScope() {
    try { var p = new URLSearchParams(location.search); return p.has('op') ? String(p.get('merchant') || '').slice(0, 64) : ''; } catch (_) { return ''; }
  }
  function chFetch(url, init) {
    return import('./request-deadline.mjs').then(function (net) { return net.deadlineFetch(url, init || {}); });
  }
  function shopApi(action, extra) {
    return chFetch('/api/shopify/status', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ action: action }, shopScope() ? { merchant: shopScope() } : {}, extra || {})),
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'shopify'); return j; }); });
  }

  /* Deux dons possibles, une seule saisie. Quand l'app Shopify et la boutique
     appartiennent à la même organisation, un POST serveur à serveur suffit et
     personne ne quitte la page : c'est le seul chemin qui marche si l'App URL
     de l'app est restée sur example.com, puisque Shopify n'aurait alors nulle
     part où renvoyer le marchand. On tente donc ce chemin d'abord, et on
     retombe sur la ronde d'autorisation classique s'il est refusé — un refus
     signifie presque toujours « organisations différentes », ce qui est
     exactement le cas que la ronde sait traiter.

     Un refus attendu ne doit rien afficher d'alarmant : on ne remonte l'erreur
     que si les DEUX chemins échouent, et c'est celle de la ronde, la plus
     parlante pour le marchand. */
  function authorizeShopify(shop) {
    return chFetch('/api/shopify/connect-direct', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ shop: shop }, shopScope() ? { merchant: shopScope() } : {})),
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
      .catch(function () { return { ok: false, body: {} }; })
      .then(function (direct) {
        if (direct.ok && direct.body && direct.body.ok) {
          /* Même atterrissage que le callback OAuth, pour que l'écran de
             réussite et la suite du parcours restent un seul chemin. */
          var url = new URL(window.location.href);
          url.searchParams.set('shopify', direct.body.warning ? 'connected-warning' : 'connected');
          window.location.assign(url.toString());
          return null;
        }
        /* Un conflit d'exclusivité n'est pas un mauvais don : cette boutique
           ou ce marchand est déjà relié. Réessayer par la ronde donnerait le
           même refus après un aller-retour inutile. */
        var code = direct.body && direct.body.error;
        if (code === 'merchant-already-connected' || code === 'shop-already-connected') {
          throw new Error(code);
        }
        return chFetch('/api/shopify/connect', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(Object.assign({ shop: shop }, shopScope() ? { merchant: shopScope() } : {})),
        })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.authorize) throw new Error(j.error || shopStr().invalid); return j; }); })
          .then(function (j) { window.location.assign(j.authorize); });
      });
  }

  function shopButton(label, fn, ghost) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'shp-btn' + (ghost ? ' is-ghost' : ' chl-copy'); b.textContent = label;
    b.addEventListener('click', function () {
      b.disabled = true;
      Promise.resolve(fn()).catch(function (e) {
        toast(shopStr().error, { type: 'warn', desc: shopError(e && e.message) });
      }).finally(function () { b.disabled = false; });
    });
    return b;
  }

  /* Les gestes lourds du panneau Shopify (réconcilier, rattraper les
     commandes, déconnecter) demandent et répondent dans une feuille Kiwi,
     traduite, au lieu des boîtes confirm/alert du navigateur (note Fable du
     30 nov. 2026). o : { title, text, rows: [[libellé, valeur]], note, ok, no,
     fallback } ; sans `no`, une seule touche (information). Fermer vaut non.
     Sans Kiwi.modal (page réduite), confirm/alert restent le repli. */
  function sheet(o) {
    var K = window.Kiwi;
    if (!K || typeof K.modal !== 'function') {
      if (o.no) return Promise.resolve(window.confirm(o.fallback || o.text || o.title));
      window.alert(o.fallback || o.text || o.title); return Promise.resolve(true);
    }
    return new Promise(function (done) {
      var m = K.modal({ title: o.title, width: 480, body: '',
        foot: (o.no ? '<button type="button" class="kb ghost" data-sheet-no></button>' : '') + '<button type="button" class="kb atlas" data-sheet-ok></button>' });
      var body = m.el.querySelector('.kiwi-modal-body'), settled = false;
      var finish = function (yes) { if (settled) return; settled = true; try { m.close(); } catch (_) {} done(yes); };
      var para = function (text, muted) { var x = document.createElement('p'); x.style.cssText = 'margin:0 0 10px;font-size:14px;line-height:1.55;' + (muted ? 'color:var(--n-600);font-size:13px;' : ''); x.textContent = text; return x; };
      if (body) {
        if (o.text) body.appendChild(para(o.text));
        if (o.rows) {
          var list = document.createElement('div'); list.setAttribute('data-sheet-rows', '');
          list.style.cssText = 'display:grid;margin:0 0 12px;border-top:1px solid var(--n-200);';
          o.rows.forEach(function (r) {
            var row = document.createElement('div'); row.style.cssText = 'display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid var(--n-200);font-size:14px;';
            var k = document.createElement('span'); k.textContent = r[0]; k.style.color = 'var(--n-600)';
            var v = document.createElement('strong'); v.textContent = String(r[1]); v.style.fontVariantNumeric = 'tabular-nums';
            row.appendChild(k); row.appendChild(v); list.appendChild(row);
          });
          body.appendChild(list);
        }
        if (o.note) body.appendChild(para(o.note, true));
      }
      if (o.no) m.el.querySelector('[data-sheet-no]').textContent = o.no;
      m.el.querySelector('[data-sheet-ok]').textContent = o.ok;
      m.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-sheet-ok]')) finish(true);
        else if (e.target.closest('[data-sheet-no]')) finish(false);
      });
      var gone = new MutationObserver(function () { if (!m.el.isConnected) { gone.disconnect(); finish(false); } });
      gone.observe(document.body, { childList: true, subtree: true });
    });
  }
  function askReconcile(s, linked, drift) {
    return sheet({ title: s.reconcileConfirm, text: s.reconcileBody.replace('{n}', linked).replace('{d}', drift),
      ok: s.reconcileOk, no: s.reconcileNo, fallback: s.reconcileConfirm });
  }

  function shopMetric(value, label) {
    var box = document.createElement('div'); box.className = 'shp-metric';
    var n = document.createElement('strong'); n.textContent = String(value || 0);
    var l = document.createElement('span'); l.textContent = label;
    box.appendChild(n); box.appendChild(l); return box;
  }

  function shopGuide(root, s) {
    var guide = document.createElement('details'); guide.className = 'shp-guide';
    var summary = document.createElement('summary'); summary.textContent = s.guideTitle; guide.appendChild(summary);
    var steps = document.createElement('ol');
    (s.guideSteps || []).forEach(function (copy) { var item = document.createElement('li'); item.textContent = copy; steps.appendChild(item); });
    guide.appendChild(steps);
    var title = document.createElement('strong'); title.textContent = s.featuresTitle; guide.appendChild(title);
    var features = document.createElement('ul');
    (s.features || []).forEach(function (copy) { var item = document.createElement('li'); item.textContent = copy; features.appendChild(item); });
    guide.appendChild(features); root.appendChild(guide);
  }

  function shopSetup(root, products, reload) {
    var s = shopStr(), pending = products || [];
    if (!pending.length) return;
    var setup = document.createElement('details'); setup.className = 'shp-list shp-setup'; setup.open = true;
    var summary = document.createElement('summary'); summary.textContent = String(pending.length) + ' · ' + s.setupTitle; setup.appendChild(summary);
    var selected = new Set(), inputs = new Map(), button;
    pending.slice(0, 100).forEach(function (product) {
      var row = document.createElement('div'); row.className = 'shp-setup-row';
      var check = document.createElement('input'); check.type = 'checkbox'; check.value = product.productId || '';
      var copy = document.createElement('span');
      var name = document.createElement('strong'); name.textContent = product.name || '';
      var meta = document.createElement('small'); meta.textContent = String(product.variants || 0) + ' ' + s.setupMeta + ' ' + String(product.stock || 0);
      copy.appendChild(name); copy.appendChild(meta);
      var price = document.createElement('input'); price.type = 'number'; price.min = '0.01'; price.max = '10000000'; price.step = '0.01'; price.inputMode = 'decimal'; price.placeholder = s.priceMAD; price.value = product.priceMAD > 0 ? String(product.priceMAD) : '';
      inputs.set(check.value, price);
      check.addEventListener('change', function () {
        if (check.checked) selected.add(check.value); else selected.delete(check.value);
        if (button) { button.disabled = !selected.size; button.textContent = s.configureSelected + (selected.size ? ' · ' + selected.size : ''); }
      });
      row.appendChild(check); row.appendChild(copy); row.appendChild(price); setup.appendChild(row);
    });
    button = shopButton(s.configureSelected, function () {
      var rows = Array.from(selected).map(function (productId) { return { productId: productId, priceMAD: Number(inputs.get(productId).value) }; });
      var invalid = rows.find(function (row) { return !Number.isFinite(row.priceMAD) || row.priceMAD <= 0; });
      if (!rows.length || invalid) { if (invalid) inputs.get(invalid.productId).focus(); throw new Error(s.invalidPrice); }
      return shopApi('configure-imports', { products: rows }).then(function (out) {
        toast(s.configured, { type: 'success', desc: String(out.updated || rows.length) });
        return out.preview ? shopPreview(root, out, reload) : reload();
      });
    });
    button.disabled = true; setup.appendChild(button); root.appendChild(setup);
  }

  function shopPreview(root, data, reload) {
    var s = shopStr(), p = data && data.preview || data || {}, c = p.counts || {};
    var alreadyActive = !!(data && data.connection && data.connection.status === 'active');
    root.textContent = '';
    var h = document.createElement('div'); h.className = 'chl-h'; h.textContent = s.mapTitle; root.appendChild(h);
    var metrics = document.createElement('div'); metrics.className = 'shp-metrics';
    metrics.appendChild(shopMetric(c.matched, s.matched));
    metrics.appendChild(shopMetric(c.barcode, s.byBarcode));
    metrics.appendChild(shopMetric(c.sku, s.bySku));
    metrics.appendChild(shopMetric(c.unmatchedKiwi, s.unmatched));
    metrics.appendChild(shopMetric(c.ambiguous, s.ambiguous));
    metrics.appendChild(shopMetric(c.unmatchedShopify, s.shopifyOnly));
    metrics.appendChild(shopMetric(c.importable, s.importable));
    root.appendChild(metrics);
    shopSetup(root, p.setup || [], reload);
    if ((p.matches || []).length) {
      var matched = document.createElement('details'); matched.className = 'shp-list';
      var ms = document.createElement('summary'); ms.textContent = (c.matched || 0) + ' ' + s.matched; matched.appendChild(ms);
      (p.matches || []).slice(0, 30).forEach(function (row) {
        var line = document.createElement('div');
        line.textContent = row.kiwiTitle + ' → ' + row.shopifyTitle + ' · ' + (row.method === 'barcode' ? s.byBarcode : s.bySku);
        matched.appendChild(line);
      });
      root.appendChild(matched);
    }
    if ((p.unmatched || []).length || (p.ambiguous || []).length) {
      var missing = document.createElement('details'); missing.className = 'shp-list';
      var us = document.createElement('summary'); us.textContent = ((p.unmatched || []).length + (p.ambiguous || []).length) + ' ' + s.unmatched; missing.appendChild(us);
      (p.unmatched || []).concat(p.ambiguous || []).slice(0, 30).forEach(function (row) {
        var line = document.createElement('div'); line.textContent = row.title + (row.sku ? ' · SKU ' + row.sku : ''); missing.appendChild(line);
      });
      root.appendChild(missing);
    }
    if ((p.unmatchedShopify || []).length) {
      var shopOnly = document.createElement('details'); shopOnly.className = 'shp-list shp-import';
      var ss = document.createElement('summary'); ss.textContent = (c.unmatchedShopify || p.unmatchedShopify.length) + ' ' + s.shopifyOnly; shopOnly.appendChild(ss);
      var importRows = p.unmatchedShopify || [];
      var eligible = importRows.filter(function (row) { return row.eligible; }).length;
      var selectedIds = new Set();
      var search = document.createElement('input'); search.className = 'shp-import-search'; search.type = 'search'; search.placeholder = s.importSearch; shopOnly.appendChild(search);
      var resultCount = document.createElement('small'); resultCount.className = 'shp-import-count'; shopOnly.appendChild(resultCount);
      var rows = document.createElement('div'); rows.className = 'shp-import-rows'; shopOnly.appendChild(rows);
      var importBtn;
      function updateImportButton() {
        if (!importBtn) return;
        var count = selectedIds.size;
        importBtn.disabled = !count; importBtn.textContent = s.importSelected + (count ? ' · ' + count + ' ' + s.selected : '');
      }
      function renderImportRows() {
        var query = String(search.value || '').trim().toLowerCase();
        var filtered = importRows.filter(function (row) {
          return !query || [row.title, row.sku, row.barcode].some(function (value) { return String(value || '').toLowerCase().indexOf(query) !== -1; });
        });
        rows.textContent = '';
        filtered.slice(0, 100).forEach(function (row) {
          var line = document.createElement('label'); line.className = 'shp-import-row';
          var check = document.createElement('input'); check.type = 'checkbox'; check.value = row.shopifyVariantId || ''; check.disabled = !row.eligible; check.checked = selectedIds.has(check.value);
          check.addEventListener('change', function () {
            if (check.checked && selectedIds.size >= 100) { check.checked = false; toast(s.importLimit, { type: 'error' }); return; }
            if (check.checked) selectedIds.add(check.value); else selectedIds.delete(check.value);
            updateImportButton();
          });
          var copy = document.createElement('span');
          var name = document.createElement('strong'); name.textContent = row.title || '';
          var meta = document.createElement('small');
          var identifier = row.barcode ? s.byBarcode + ' ' + row.barcode : row.sku ? 'SKU ' + row.sku : '';
          var reason = row.reason === 'missing-identifier' ? s.missingIdentifier : row.reason === 'duplicate-identifier' ? s.duplicateIdentifier : row.reason ? s.identifierUsed : '';
          meta.textContent = [row.quantity == null ? '' : String(row.quantity), identifier, reason].filter(Boolean).join(' · ');
          copy.appendChild(name); copy.appendChild(meta); line.appendChild(check); line.appendChild(copy); rows.appendChild(line);
        });
        resultCount.textContent = String(Math.min(filtered.length, 100)) + ' / ' + String(filtered.length);
      }
      search.addEventListener('input', renderImportRows);
      var hint = document.createElement('p'); hint.className = 'chl-note shp-warn'; hint.textContent = s.importHint; shopOnly.appendChild(hint);
      if (eligible) {
        importBtn = shopButton(s.importSelected, function () {
          var ids = Array.from(selectedIds);
          if (!ids.length) throw new Error(s.importSelected);
          return shopApi('import-selected', { variantIds: ids }).then(function (out) {
            toast(s.imported, { type: 'success', desc: String(out.imported || ids.length) + ' ' + s.importedCount });
            return out.preview ? shopPreview(root, out, reload) : reload();
          });
        });
        importBtn.disabled = true;
        shopOnly.appendChild(importBtn);
      }
      renderImportRows();
      root.appendChild(shopOnly);
    }
    if (c.matched && !(p.setup || []).length && !alreadyActive) {
      var warn = document.createElement('p'); warn.className = 'chl-note shp-warn'; warn.textContent = s.activateWarn; root.appendChild(warn);
      var acknowledge = document.createElement('label'); acknowledge.className = 'shp-ack';
      var ack = document.createElement('input'); ack.type = 'checkbox';
      var ackCopy = document.createElement('span'); ackCopy.textContent = s.acknowledge;
      acknowledge.appendChild(ack); acknowledge.appendChild(ackCopy); root.appendChild(acknowledge);
      var activate = shopButton(s.activate, function () {
        return shopApi('activate').then(function (out) { toast(s.active, { type: 'success' }); return reload(out); });
      });
      activate.disabled = true; ack.addEventListener('change', function () { activate.disabled = !ack.checked; }); root.appendChild(activate);
    } else if ((p.setup || []).length && !alreadyActive) {
      var finishSetup = document.createElement('p'); finishSetup.className = 'chl-note shp-warn'; finishSetup.textContent = s.finishSetup; root.appendChild(finishSetup);
    } else if (!c.matched) {
      var noLinks = document.createElement('p'); noLinks.className = 'chl-note shp-warn'; noLinks.textContent = s.noLinks; root.appendChild(noLinks);
    }
  }

  function renderShopify(root, status) {
    var s = shopStr(); root.textContent = '';
    var intro = document.createElement('p'); intro.className = 'chl-hdr'; intro.textContent = s.intro; root.appendChild(intro);
    shopGuide(root, s);
    var connection = status && status.connection;
    if (!connection) {
      if (status && status.legacyWebhookLinks) {
        var legacy = document.createElement('div'); legacy.className = 'chl-once'; legacy.textContent = s.legacy; root.appendChild(legacy);
      }
      var f = document.createElement('label'); f.className = 'chl-f';
      var lb = document.createElement('span'); lb.className = 'chl-f-l'; lb.textContent = s.domain;
      var input = document.createElement('input'); input.className = 'chl-f-v chl-in'; input.placeholder = s.domainPh; input.autocomplete = 'url'; input.inputMode = 'url';
      f.appendChild(lb); f.appendChild(input); root.appendChild(f);
      root.appendChild(shopButton(s.authorize, function () {
        var shop = String(input.value || '').trim(); if (!shop) { input.focus(); throw new Error(s.invalid); }
        return authorizeShopify(shop);
      }));
      return;
    }

    var store = document.createElement('div'); store.className = 'shp-store';
    var storeLabel = document.createElement('span'); storeLabel.textContent = s.connected;
    var storeName = document.createElement('strong'); storeName.textContent = connection.shop;
    var storeId = document.createElement('div'); storeId.className = 'shp-store-id';
    storeId.appendChild(storeLabel); storeId.appendChild(storeName); store.appendChild(storeId);
    var storeActs = document.createElement('div'); storeActs.className = 'shp-store-acts'; store.appendChild(storeActs); root.appendChild(store);
    storeActs.appendChild(shopButton(s.reauthorize, function () { return authorizeShopify(connection.shop); }, true));
    storeActs.appendChild(shopButton(s.disconnect, function () {   // la boutique redevient libre pour un autre commerce (status.js › disconnect)
      var ask = s.confirmOff.replace(/\{shop\}/, connection.shop);
      return sheet({ title: s.disconnect, text: ask, ok: s.disconnect, no: s.reconcileNo, fallback: ask }).then(function (yes) {
        if (!yes) return null;
        return shopApi('disconnect').then(function () { toast(s.off, { type: 'success' }); return loadShopify(root); });
      });
    }, true)).classList.add('is-danger');

    var select = document.createElement('select'); select.className = 'chl-f-v chl-in shp-select';
    select.setAttribute('aria-label', s.location);
    var first = document.createElement('option'); first.value = ''; first.textContent = s.location; select.appendChild(first);
    (status.locations || []).forEach(function (loc) {
      var option = document.createElement('option'); option.value = loc.id; option.textContent = loc.name;
      if (connection.location && connection.location.id === loc.id) option.selected = true;
      select.appendChild(option);
    });
    var where = document.createElement('div'); where.className = 'shp-where';
    var whereLabel = document.createElement('div'); whereLabel.className = 'chl-h'; whereLabel.textContent = s.location; where.appendChild(whereLabel);
    var whereRow = document.createElement('div'); whereRow.className = 'shp-where-row'; whereRow.appendChild(select); where.appendChild(whereRow);
    var previewSlot = document.createElement('div'); previewSlot.className = 'shp-preview';
    var reload = function () { return loadShopify(root); };
    var mapButton = shopButton(connection.location ? s.refresh : s.inspect, function () {
      if (!select.value) { select.focus(); throw new Error(s.location); }
      var sameLocation = connection.location && connection.location.id === select.value;
      var action = sameLocation ? 'refresh-mapping' : 'select-location';
      var payload = sameLocation ? null : { locationId: select.value };
      return shopApi(action, payload).then(function (out) { shopPreview(previewSlot, out, reload); });
    }, connection.status === 'active');
    whereRow.appendChild(mapButton);
    var issuesSlot = document.createElement('div'); issuesSlot.className = 'shp-slot';
    var activitySlot = document.createElement('div'); activitySlot.className = 'shp-slot';
    var syncLine = null;

    if (connection.status === 'active') {
      var live = document.createElement('div'); live.className = 'shp-live';
      var linkedCount = Number(status.mapping.active || 0) + Number(status.mapping.drift || 0);
      var liveHead = document.createElement('div'); liveHead.className = 'shp-live-head';
      var liveTitle = document.createElement('strong'); liveTitle.textContent = linkedCount ? s.active : s.connectedNoLinks; liveHead.appendChild(liveTitle);
      syncLine = document.createElement('span');
      syncLine.textContent = s.lastSync.charAt(0).toUpperCase() + s.lastSync.slice(1) + ' · ' + (connection.lastSyncTs ? new Date(connection.lastSyncTs).toLocaleString(document.documentElement.lang || undefined) : s.neverSynced);
      liveHead.appendChild(syncLine); live.appendChild(liveHead);
      var tiles = document.createElement('div'); tiles.className = 'shp-metrics';
      [[linkedCount, s.linkedVariants, ''], [status.queue.pending || 0, s.pending, 'wait'], [status.queue.failed || 0, s.failed, 'bad'], [status.mapping.drift || 0, s.drift, 'wait']]
        .concat(status.mapping.missing ? [[status.mapping.missing, s.missing, 'bad']] : []).forEach(function (m) {
          var tile = document.createElement('div'); tile.className = 'shp-metric'; if (m[0] && m[2]) tile.setAttribute('data-tone', m[2]);
          var v = document.createElement('div'); v.className = 'shp-metric-v'; v.textContent = String(m[0]); var l = document.createElement('span'); l.textContent = m[1];
          tile.appendChild(v); tile.appendChild(l); tiles.appendChild(tile);
        });
      live.appendChild(tiles); root.appendChild(live); root.appendChild(issuesSlot);
      var actions = document.createElement('div'); actions.className = 'shp-actions';
      if (linkedCount) actions.appendChild(shopButton(s.reconcile, function () { return askReconcile(s, linkedCount, Number(status.mapping.drift || 0)).then(function (yes) { if (yes) return shopApi('reconcile').then(reload); }); }));
      if (status.queue.failed || (status.orderIssues || []).some(function (i) { return i.code === 'stock-dead'; })) actions.appendChild(shopButton(s.retry, function () { return shopApi('retry').then(reload); }, true));
      /* Des commandes en ligne que Kiwi n'a jamais reçues (webhooks refusés) :
         on les relit chez Shopify, on montre ce qui serait retiré, puis on le
         retire une seule fois. Voir functions/api/shopify/_replay-orders.js. */
      if (linkedCount) actions.appendChild(shopButton(s.replay, function () {
        var fill = function (t, r) {
          return t.replace('{o}', r.orders).replace('{p}', r.pieces).replace('{l}', r.lines)
            .replace('{c}', r.counted).replace('{u}', r.unmatched).replace('{s}', r.short || 0);
        };
        /* Un passage lit au plus 1 000 commandes et garde sa position côté serveur
           (`more`) : un lot sans rien à retirer est passé pour aller au suivant,
           un lot appliqué enchaîne sur l'aperçu du suivant. Borné, au cas où. */
        var rounds = 0, applied = false;
        var step = function () {
          return shopApi('replay-orders', { dryRun: true }).then(function (out) {
            var r = out.result || {};
            if (!r.lines) {
              if (r.more && ++rounds < 40) return shopApi('replay-orders').then(step);
              if (applied) return reload();
              return sheet({ title: s.replay, text: s.replayNone, ok: s.replayGot });
            }
            var L = s.replayRows;
            return sheet({ title: s.replay, rows: [[L.o, r.orders], [L.p, r.pieces], [L.l, r.lines], [L.c, r.counted], [L.u, r.unmatched], [L.s, r.short || 0]],
              note: s.replayNote, ok: s.replayOk, no: s.reconcileNo, fallback: fill(s.replayAsk, r) }).then(function (yes) {
              if (!yes) return applied ? reload() : undefined;
              return shopApi('replay-orders').then(function (done) {
                applied = true;
                return sheet({ title: s.replay, text: fill(s.replayDone, done.result || r), ok: s.replayGot }).then(function () {
                  if (done.result && done.result.more && ++rounds < 40) return step();
                  return reload();
                });
              });
            });
          });
        };
        return step();
      }, true));
      root.appendChild(actions); root.appendChild(activitySlot);
    } else root.appendChild(issuesSlot);
    root.appendChild(where);
    var retryIssue = { label: s.retry, run: function () { return shopApi('retry').then(reload); } };
    var openMapping = { label: s.refresh, run: function () { if (previewSlot.scrollIntoView) previewSlot.scrollIntoView({ block: 'nearest' }); mapButton.click(); return Promise.resolve(); } };
    var reconcileIssue = { label: s.reconcile, run: function () { var linked = Number(status.mapping.active || 0) + Number(status.mapping.drift || 0); return askReconcile(s, linked, Number(status.mapping.drift || 0)).then(function (yes) { if (yes) return shopApi('reconcile').then(reload); }); } };
    var reauthIssue = { label: s.reauthorize, run: function () { return authorizeShopify(connection.shop); } };
    if (connection.status === 'active') import('./channel-activity.js?v=10').then(({ paintActivity, when, causeActions }) => {
      /* Les boutons d'un envoi échoué suivent ses causes : accès perdu → Réautoriser (toujours en premier), article introuvable → correspondances, sinon Réessayer. */
      var byKind = { reauth: reauthIssue, mapping: openMapping, retry: retryIssue };
      var failedAct = function (x) { var list = causeActions(x).map(function (k) { return byKind[k]; }); return list.length ? list : [retryIssue]; };
      paintActivity(activitySlot, status.activity || [], Date.now(), { shop: connection.shop, actions: { 'push:failed': failedAct, 'order:dead': retryIssue, 'push:drift': reconcileIssue } });
      if (syncLine && connection.lastSyncTs) syncLine.textContent = s.lastSync.charAt(0).toUpperCase() + s.lastSync.slice(1) + ' · ' + when(connection.lastSyncTs);
    }).catch(function () {});
    import('./channel-health.js?v=12').then(({ paintIssues }) => paintIssues(issuesSlot, status.orderIssues, connection, {
      button: shopButton, actions: { 'stock-pending': retryIssue, 'stock-dead': retryIssue, 'stock-short': openMapping },
    }));
    root.appendChild(previewSlot);
    shopSetup(previewSlot, status.setup || [], reload);
  }

  function loadShopify(root) {
    root.classList.add('is-loading');
    return chFetch('/api/shopify/status' + (shopScope() ? '?merchant=' + encodeURIComponent(shopScope()) : ''), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'shopify'); return j; }); })
      .then(function (j) { renderShopify(root, j); return j; })
      .finally(function () { root.classList.remove('is-loading'); });
  }

  function openShopify() {
    var s = shopStr(), m = window.Kiwi.modal({ title: s.title, width: 680, body: '' });
    var slot = m && m.el && m.el.querySelector('.kiwi-modal-body');
    if (!slot) { if (m && m.close) m.close(); return Promise.resolve(false); }
    var root = document.createElement('div'); root.className = 'chl shp'; slot.appendChild(root);
    return loadShopify(root).then(function () { return true; }).catch(function (e) {
      root.textContent = ''; var err = document.createElement('div'); err.className = 'chl-once'; err.textContent = shopError(e && e.message); root.appendChild(err); return false;
    });
  }

  /* Un bloc « valeur + bouton copier ». Le jeton passe par textContent, jamais
   * par innerHTML : c'est une chaîne que le serveur vient de fabriquer, elle n'a
   * aucune raison de traverser un parseur HTML. */
  function field(label, value, mono) {
    var wrap = document.createElement('div');
    wrap.className = 'chl-f';
    var lb = document.createElement('div');
    lb.className = 'chl-f-l'; lb.textContent = label;
    var row = document.createElement('div');
    row.className = 'chl-f-r';
    var v = document.createElement('code');
    v.className = 'chl-f-v' + (mono ? ' is-key' : ''); v.textContent = value;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'chl-copy'; btn.textContent = str().copy;
    btn.addEventListener('click', function () {
      try { navigator.clipboard.writeText(value); } catch (_) {}
      btn.textContent = str().copied;
      setTimeout(function () { btn.textContent = str().copy; }, 1600);
    });
    row.appendChild(v); row.appendChild(btn);
    wrap.appendChild(lb); wrap.appendChild(row);
    return wrap;
  }

  /* Le champ où le commerçant recopie la clé que Shopify vient de lui montrer.
   * Il part vers le serveur et n'en revient jamais : rien dans l'API ne peut
   * le relire. Tant qu'il n'est pas enregistré, la porte refuse tout — et le
   * dire ici évite au commerçant de croire que coller l'adresse suffisait. */
  function sigField(linkId) {
    var s = str();
    var wrap = document.createElement('div');
    wrap.className = 'chl-f';
    var lb = document.createElement('div');
    lb.className = 'chl-f-l'; lb.textContent = s.sig;
    var row = document.createElement('div');
    row.className = 'chl-f-r';
    var inp = document.createElement('input');
    inp.type = 'text'; inp.className = 'chl-f-v chl-in'; inp.placeholder = s.sigPh;
    inp.setAttribute('autocomplete', 'off'); inp.setAttribute('spellcheck', 'false');
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'chl-copy'; btn.textContent = s.save;

    btn.addEventListener('click', function () {
      var v = String(inp.value || '').trim();
      if (!v) { inp.focus(); return; }
      btn.disabled = true; btn.textContent = s.saving;
      chFetch('/api/channel/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: linkId, config: { shopifySecret: v } }),
      })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
        .then(function (out) {
          if (out.status !== 200 || !out.j || !out.j.ok) throw new Error('save');
          btn.textContent = s.savedT;
          inp.value = ''; inp.disabled = true;
          inp.placeholder = s.savedT;
          toast(s.savedT, { type: 'success', desc: s.savedD });
        })
        .catch(function () {
          btn.disabled = false; btn.textContent = s.save;
          toast(s.saveErr, { type: 'warn', desc: s.saveErrD });
        });
    });

    row.appendChild(inp); row.appendChild(btn);
    wrap.appendChild(lb); wrap.appendChild(row);
    return wrap;
  }

  function steps(s) {
    var ol = document.createElement('ol');
    ol.className = 'chl-steps';
    [s.st1, s.st2, s.st3].forEach(function (t) {
      var li = document.createElement('li'); li.textContent = t; ol.appendChild(li);
    });
    return ol;
  }

  function panel(channel, res) {
    var s = str();
    var box = document.createElement('div');
    box.className = 'chl';

    var hdr = document.createElement('p');
    hdr.className = 'chl-hdr'; hdr.textContent = s.hdr;
    box.appendChild(hdr);

    /* ── Shopify : réception native ──────────────────────────────────────────
     * Pas de jeton porteur à recopier ici — Shopify ne saurait pas l'envoyer.
     * L'identité est dans l'adresse, la preuve est dans la signature. Le seul
     * secret qui circule va donc dans l'autre sens : de Shopify vers Kiwi. */
    if (channel === 'shopify' && res.webhook) {
      box.appendChild(field(s.hook, res.webhook, false));

      var hs = document.createElement('div');
      hs.className = 'chl-h'; hs.textContent = s.steps;
      box.appendChild(hs);
      box.appendChild(steps(s));

      box.appendChild(sigField(res.key && res.key.id));

      var ps = document.createElement('p');
      ps.className = 'chl-note'; ps.textContent = note(channel);
      box.appendChild(ps);
      return box;
    }

    var warn = document.createElement('div');
    warn.className = 'chl-once'; warn.textContent = s.once;
    box.appendChild(warn);

    box.appendChild(field(s.addr, res.endpoint, false));
    box.appendChild(field(s.key, res.token, true));

    var h = document.createElement('div');
    h.className = 'chl-h'; h.textContent = s.what;
    box.appendChild(h);
    var p = document.createElement('p');
    p.className = 'chl-note'; p.textContent = note(channel);
    box.appendChild(p);

    var h2 = document.createElement('div');
    h2.className = 'chl-h'; h2.textContent = s.fmt;
    box.appendChild(h2);
    var pre = document.createElement('pre');
    pre.className = 'chl-pre';
    pre.textContent = 'POST ' + res.endpoint + '\nAuthorization: Bearer ' + '<' + s.key.toLowerCase() + '>' + '\nContent-Type: application/json\n\n' + SAMPLE;
    box.appendChild(pre);

    return box;
  }


  /* ── Ozon Express (propriétaire, 30 octobre 2026) ─────────────────────────
   * Chaque commerce du compte se relie à SON compte Ozon : l'ID client et la
   * clé API (client.ozoneexpress.ma › Compte › « Générer votre clé API »). Le
   * serveur vérifie la clé auprès d'Ozon avant de la garder, chiffrée, et ne la
   * renvoie jamais (functions/api/ozon/account.js). Les commerces viennent de
   * /api/me : ce panneau ne lit aucun autre module du tableau de bord. */
  var OZ = {
    fr: { title: 'Ozon Express', intro: 'Les colis partent depuis la caisse, le suivi s’affiche sur chaque commande, et une vente entre dans le chiffre d’affaires quand Ozon indique « Payé ».',
      how: 'Sur client.ozoneexpress.ma, ouvrez Compte puis « Générer votre clé API ». Recopiez ici votre ID client et la clé.',
      steps: ['Connectez-vous sur client.ozoneexpress.ma.', 'Ouvrez Compte, puis « Générer votre clé API ».', 'Recopiez ici votre ID client et la clé.'], pickup: 'Ramassage',
      customer: 'ID client Ozon', key: 'Clé API Ozon', pickup0: 'Ozon ramasse les colis à la boutique', pickup1: 'Les colis partent de mon stock chez Ozon',
      connect: 'Relier ce commerce', checking: 'Vérification auprès d’Ozon…', connected: 'Relié', client: 'client', disconnect: 'Déconnecter', confirmOff: 'Déconnecter Ozon pour ce commerce ? Les colis déjà créés gardent leur suivi.',
      saved: 'Ozon Express relié', off: 'Ozon Express déconnecté', safe: 'La clé est vérifiée auprès d’Ozon, puis gardée chiffrée sur le serveur. Elle ne s’affiche plus jamais, même à vous.',
      none: 'Aucun commerce trouvé sur ce compte. Ouvrez ce panneau depuis le compte du commerçant.', load: 'Impossible de lire l’état Ozon. Vérifiez la connexion.',
      err: { 'bad-customer-id': 'L’ID client Ozon est un nombre.', 'bad-api-key': 'Cette clé ne ressemble pas à une clé Ozon. Recopiez-la sans espace.', 'ozon-key-refused': 'Ozon refuse cette clé. Vérifiez l’ID client et la clé.', 'ozon-unreachable': 'Ozon ne répond pas. Réessayez dans un instant.', 'not-configured': 'Le serveur n’est pas prêt à garder la clé. Contactez le support Kiwi.', 'forbidden-merchant': 'Seul le propriétaire du commerce peut relier Ozon.', 'no-db': 'Service indisponible. Réessayez dans un instant.' } },
    en: { title: 'Ozon Express', intro: 'Parcels leave from the till, tracking shows on every order, and a sale counts in revenue when Ozon says “Paid”.',
      how: 'On client.ozoneexpress.ma, open Account then “Generate your API key”. Copy your customer ID and the key here.',
      steps: ['Sign in on client.ozoneexpress.ma.', 'Open Account, then “Generate your API key”.', 'Copy your customer ID and the key here.'], pickup: 'Pickup',
      customer: 'Ozon customer ID', key: 'Ozon API key', pickup0: 'Ozon picks parcels up at the shop', pickup1: 'Parcels leave from my stock at Ozon',
      connect: 'Connect this business', checking: 'Checking with Ozon…', connected: 'Connected', client: 'customer', disconnect: 'Disconnect', confirmOff: 'Disconnect Ozon for this business? Parcels already created keep their tracking.',
      saved: 'Ozon Express connected', off: 'Ozon Express disconnected', safe: 'The key is checked with Ozon, then kept encrypted on the server. It is never shown again, not even to you.',
      none: 'No business found on this account. Open this panel from the merchant account.', load: 'Could not read the Ozon status. Check the connection.',
      err: { 'bad-customer-id': 'The Ozon customer ID is a number.', 'bad-api-key': 'This does not look like an Ozon key. Copy it without spaces.', 'ozon-key-refused': 'Ozon refuses this key. Check the customer ID and the key.', 'ozon-unreachable': 'Ozon is not answering. Try again in a moment.', 'not-configured': 'The server is not ready to keep the key. Contact Kiwi support.', 'forbidden-merchant': 'Only the business owner can connect Ozon.', 'no-db': 'Service unavailable. Try again in a moment.' } },
    ar: { title: 'Ozon Express', intro: 'تنطلق الطرود من الصندوق، ويظهر التتبع في كل طلب، وتُحتسب البيعة في رقم المعاملات عندما يشير أوزون إلى «مدفوع».',
      how: 'على client.ozoneexpress.ma افتح الحساب ثم «إنشاء مفتاح API». انسخ رقم الزبون والمفتاح هنا.',
      steps: ['سجّل الدخول على client.ozoneexpress.ma.', 'افتح الحساب ثم «إنشاء مفتاح API».', 'انسخ رقم الزبون والمفتاح هنا.'], pickup: 'الاستلام',
      customer: 'رقم زبون أوزون', key: 'مفتاح API أوزون', pickup0: 'أوزون يستلم الطرود من المتجر', pickup1: 'الطرود تنطلق من مخزوني لدى أوزون',
      connect: 'ربط هذا النشاط', checking: 'جارٍ التحقق لدى أوزون…', connected: 'مربوط', client: 'الزبون', disconnect: 'فصل', confirmOff: 'فصل أوزون عن هذا النشاط؟ تحتفظ الطرود المنشأة بتتبعها.',
      saved: 'تم ربط أوزون إكسبريس', off: 'تم فصل أوزون إكسبريس', safe: 'يتم التحقق من المفتاح لدى أوزون ثم يُحفظ مشفراً على الخادم. لن يظهر مرة أخرى، ولا حتى لك.',
      none: 'لم يُعثر على أي نشاط في هذا الحساب. افتح هذه اللوحة من حساب التاجر.', load: 'تعذرت قراءة حالة أوزون. تحقق من الاتصال.',
      err: { 'bad-customer-id': 'رقم زبون أوزون عدد.', 'bad-api-key': 'هذا لا يشبه مفتاح أوزون. انسخه دون مسافات.', 'ozon-key-refused': 'أوزون يرفض هذا المفتاح. تحقق من رقم الزبون والمفتاح.', 'ozon-unreachable': 'أوزون لا يستجيب. أعد المحاولة بعد قليل.', 'not-configured': 'الخادم غير جاهز لحفظ المفتاح. اتصل بدعم Kiwi.', 'forbidden-merchant': 'صاحب النشاط وحده يمكنه ربط أوزون.', 'no-db': 'الخدمة غير متاحة. أعد المحاولة بعد قليل.' } },
  };
  function ozStr() { return OZ[LANG()] || OZ.fr; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ozJson(url, init) {
    return chFetch(url, Object.assign({ credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }, init || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'http-' + r.status); throw e; } return j; }); });
  }
  function ozStore(store, s) {
    var card = el('div', 'oz-store');
    var head = el('div', 'oz-head');
    head.appendChild(el('b', '', store.name || store.merchant));
    var side = el('div', 'oz-side'); head.appendChild(side);
    var chip = el('span', 'oz-chip'); side.appendChild(chip);
    card.appendChild(head);
    var body = el('div', 'oz-body'); card.appendChild(body);
    function paint(state) {
      body.textContent = '';
      chip.textContent = '';
      if (state && state.connected) { chip.appendChild(document.createTextNode(s.connected + ' · ' + s.client + ' ')); chip.appendChild(el('code', '', '••' + state.customerTail)); }
      chip.hidden = !(state && state.connected);
      var oldOff = side.querySelector('.oz-off'); if (oldOff) oldOff.remove();
      if (state && state.connected) {
        var modes = el('div', 'oz-modes'); modes.setAttribute('role', 'radiogroup'); modes.setAttribute('aria-label', s.pickup);
        modes.appendChild(el('span', 'oz-glabel', s.pickup));
        [0, 1].forEach(function (m) {
          var lab = el('label', 'oz-mode'); var r = document.createElement('input');
          r.type = 'radio'; r.name = 'oz-pick-' + store.merchant; r.checked = Number(state.pickupMode) === m;
          r.addEventListener('change', function () {
            ozJson('/api/ozon/account', { method: 'PATCH', body: JSON.stringify({ merchant: store.merchant, pickupMode: m }) })
              .then(paint).catch(function (e) { toast((s.err[e.message] || s.load), { type: 'warn' }); });
          });
          lab.appendChild(r); lab.appendChild(document.createTextNode(m ? s.pickup1 : s.pickup0)); modes.appendChild(lab);
        });
        body.appendChild(modes);
        var off = el('button', 'oz-off', s.disconnect); off.type = 'button';
        off.addEventListener('click', async function () {
          if (!await (window.Kiwi.ask || window.confirm)(s.confirmOff, { yes: s.disconnect, danger: true })) return;
          ozJson('/api/ozon/account?merchant=' + encodeURIComponent(store.merchant), { method: 'DELETE' })
            .then(function () { toast(s.off, { type: 'success' }); paint({ connected: false }); })
            .catch(function (e) { toast((s.err[e.message] || s.load), { type: 'warn' }); });
        });
        side.appendChild(off);
        return;
      }
      var grid = el('div', 'oz-grid');
      var idL = el('label', 'oz-f', s.customer), id = document.createElement('input');
      id.inputMode = 'numeric'; id.autocomplete = 'off'; id.maxLength = 12; idL.appendChild(id);
      var keyL = el('label', 'oz-f', s.key), key = document.createElement('input');
      key.type = 'password'; key.autocomplete = 'off'; key.spellcheck = false; key.maxLength = 200; keyL.appendChild(key);
      grid.appendChild(idL); grid.appendChild(keyL); body.appendChild(grid);
      var modes = el('div', 'oz-modes'), pick = 0; modes.setAttribute('role', 'radiogroup'); modes.setAttribute('aria-label', s.pickup);
      modes.appendChild(el('span', 'oz-glabel', s.pickup));
      [0, 1].forEach(function (m) {
        var lab = el('label', 'oz-mode'), r = document.createElement('input');
        r.type = 'radio'; r.name = 'oz-new-' + store.merchant; r.checked = m === 0;
        r.addEventListener('change', function () { pick = m; });
        lab.appendChild(r); lab.appendChild(document.createTextNode(m ? s.pickup1 : s.pickup0)); modes.appendChild(lab);
      });
      body.appendChild(modes);
      var err = el('div', 'oz-err'); err.setAttribute('role', 'alert'); body.appendChild(err);
      var go = el('button', 'oz-go', s.connect); go.type = 'button';
      go.addEventListener('click', function () {
        err.textContent = '';
        go.disabled = true; go.textContent = s.checking;
        ozJson('/api/ozon/account', { method: 'POST', body: JSON.stringify({ merchant: store.merchant, customerId: id.value.trim(), apiKey: key.value.trim(), pickupMode: pick }) })
          .then(function (j) { key.value = ''; toast(s.saved, { type: 'success' }); paint(j); })
          .catch(function (e) { err.textContent = s.err[e.message] || s.load; go.disabled = false; go.textContent = s.connect; });
      });
      body.appendChild(go);
    }
    body.appendChild(el('div', 'oz-wait', '…'));
    ozJson('/api/ozon/account?merchant=' + encodeURIComponent(store.merchant))
      .then(paint).catch(function () { body.textContent = ''; body.appendChild(el('div', 'chl-once', s.load)); });
    return card;
  }
  function openOzon() {
    var s = ozStr(), m = window.Kiwi.modal({ title: s.title, width: 620, body: '' });
    var slot = m && m.el && m.el.querySelector('.kiwi-modal-body');
    if (!slot) { if (m && m.close) m.close(); return Promise.resolve(false); }
    var root = el('div', 'chl oz'); slot.appendChild(root);
    root.appendChild(el('p', 'chl-hdr', s.intro));
    var how = el('ol', 'oz-how');
    s.steps.forEach(function (step) {
      var li = el('li'), line = el('span'), parts = step.split('client.ozoneexpress.ma');
      li.appendChild(line);
      line.appendChild(document.createTextNode(parts[0]));
      if (parts.length > 1) {
        var a = el('a', 'oz-link', 'client.ozoneexpress.ma');
        a.href = 'https://client.ozoneexpress.ma/'; a.target = '_blank'; a.rel = 'noopener';
        line.appendChild(a); line.appendChild(document.createTextNode(parts.slice(1).join('client.ozoneexpress.ma')));
      }
      how.appendChild(li);
    });
    root.appendChild(how);
    var list = el('div', 'oz-list'); root.appendChild(list);
    root.appendChild(el('p', 'oz-safe', s.safe));
    /* Operator view (?op=1&merchant=…): the store on screen is the client's,
       not one of the operator's own. The server still checks the operator is
       named on it before any read or write (functions/api/ozon/_lib.js). */
    var opSlug = '';
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('op') === '1') opSlug = String(q.get('merchant') || '').slice(0, 64);
    } catch (_) {}
    if (opSlug) { list.appendChild(ozStore({ merchant: opSlug, name: opSlug }, s)); return Promise.resolve(true); }
    return ozJson('/api/me').then(function (me) {
      var stores = (me && Array.isArray(me.stores) ? me.stores : []).filter(function (x) { return x && x.merchant; });
      if (!stores.length) { list.appendChild(el('div', 'chl-once', s.none)); return false; }
      stores.forEach(function (x) { list.appendChild(ozStore(x, s)); });
      return true;
    }).catch(function () { list.appendChild(el('div', 'chl-once', s.load)); return false; });
  }

  function connect(channel, label) {
    channel = String(channel || 'generic');
    if (channel === 'shopify') return openShopify();
    if (channel === 'ozon') return openOzon();
    return chFetch('/api/channel/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: channel, label: String(label || '') }),
    })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (out) {
        var s = str();
        if (out.status !== 200 || !out.j || !out.j.ok || !out.j.token) {
          toast(s.err, { type: 'warn', desc: s.errSub });
          return false;
        }
        /* Kiwi.modal interpole `body` dans du innerHTML : lui passer un nœud
         * DOM y écrit « [object HTMLDivElement] ». On ouvre donc une coque vide
         * et on monte le panneau dedans — le jeton continue de passer par
         * textContent, sans jamais traverser un parseur HTML.
         *
         * Et surtout : si la fenêtre ne s'ouvre pas, on ne dit PAS que c'est
         * fait. La clé existe côté serveur mais le commerçant n'a pas pu la
         * lire — un toast vert ici serait exactement le mensonge que ce module
         * a été écrit pour supprimer. */
        var m = null;
        try {
          m = window.Kiwi.modal({ title: s.title + ' · ' + (label || channel), width: 620, body: '' });
          var slot = m && m.el && m.el.querySelector('.kiwi-modal-body');
          if (!slot) throw new Error('no modal body');
          slot.appendChild(panel(channel, out.j));
        } catch (_) {
          if (m && m.close) { try { m.close(); } catch (__) {} }
          toast(s.err, { type: 'warn', desc: s.errSub });
          return false;
        }
        toast(s.done, { type: 'success' });
        return true;
      })
      .catch(function () { toast(str().err, { type: 'warn', desc: str().errSub }); return false; });
  }

  function list() {
    return chFetch('/api/channel/keys', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.keys) || []; })
      .catch(function () { return []; });
  }

  var CSS = '\
  .chl { display:flex; flex-direction:column; gap:14px; }\
  .chl-hdr { margin:0; font-size:13px; line-height:1.55; color:var(--n-600); }\
  .chl-once { padding:10px 12px; border-radius:10px; background:rgba(217,154,43,.12); color:#8A6210; font-size:12.5px; font-weight:600; }\
  .chl-once:has(.shp-btn) { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }\
  .chl-once .shp-btn { min-height:44px; margin-inline-start:auto; }\
  .chl-f-l { font-size:11px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; color:var(--n-500); margin-bottom:6px; }\
  .chl-f-r { display:flex; align-items:stretch; gap:8px; }\
  .chl-f-v { flex:1; min-width:0; padding:9px 11px; border:1px solid var(--n-200); border-radius:9px; background:var(--paper-soft);\
             font-family:var(--mono,ui-monospace,monospace); font-size:12px; color:var(--ink); overflow-x:auto; white-space:nowrap; }\
  .chl-f-v.is-key { color:var(--atlas); }\
  .chl-copy { flex:0 0 auto; padding:0 14px; border:0; border-radius:9px; background:var(--atlas); color:#fff;\
              font-size:12px; font-weight:600; cursor:pointer; }\
  .chl-h { font-size:11px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; color:var(--n-500); margin-top:2px; }\
  .chl-note { margin:0; font-size:13px; line-height:1.6; color:var(--n-600); }\
  .chl-pre { margin:0; padding:12px; border-radius:10px; background:var(--paper-soft); border:1px solid var(--n-200);\
             font-family:var(--mono,ui-monospace,monospace); font-size:11.5px; line-height:1.6; color:var(--n-600); overflow-x:auto; }\
  .chl-in { white-space:normal; outline:none; }\
  .chl-in:focus { border-color:var(--atlas); }\
  .chl-in:disabled { color:var(--n-500); }\
  .chl-copy:disabled { opacity:.6; cursor:default; }\
  .chl-steps { margin:0; padding-inline-start:18px; display:flex; flex-direction:column; gap:6px;\
               font-size:13px; line-height:1.55; color:var(--n-600); }\
  .shp.is-loading { opacity:.65; pointer-events:none; }\
  .shp-btn { display:inline-flex; align-items:center; justify-content:center; min-height:38px; padding:0 14px; border:1px solid transparent; border-radius:9px; font:inherit; font-size:12.5px; font-weight:600; cursor:pointer; align-self:flex-start; }\
  .shp-btn.is-ghost { background:transparent; color:var(--atlas); border-color:var(--n-200); }\
  .shp-btn.is-ghost:hover { border-color:var(--atlas); }\
  .shp-btn.is-danger { color:#b43b2c; }\
  .shp-btn.is-danger:hover { border-color:#b43b2c; }\
  .shp-btn:disabled { opacity:.6; cursor:default; }\
  .shp-store,.shp-live { display:flex; flex-direction:column; gap:4px; padding:12px; border:1px solid var(--n-200); border-radius:11px; background:var(--paper-soft); }\
  .shp-store { flex-direction:row; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; padding:14px; }\
  .shp-store-id { display:flex; flex-direction:column; gap:3px; min-width:0; }\
  .shp-store-acts { display:flex; flex-wrap:wrap; gap:8px; }\
  .shp-live { gap:12px; padding:14px; }\
  .shp-live-head { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:4px 12px; }\
  .shp-live-head strong { display:flex; align-items:center; gap:8px; }\
  .shp-live-head strong::before { content:""; width:8px; height:8px; border-radius:50%; background:var(--atlas); box-shadow:0 0 0 3px color-mix(in srgb, var(--atlas) 18%, transparent); }\
  .shp-live .shp-metric { background:var(--surface, var(--paper)); }\
  .shp-metric-v { color:var(--ink); font-size:20px; font-weight:600; line-height:1.2; font-variant-numeric:tabular-nums; }\
  .shp-metric[data-tone="wait"] .shp-metric-v { color:#8A6210; }\
  .shp-metric[data-tone="bad"] .shp-metric-v { color:#b43b2c; }\
  html[data-theme="dark"] .shp-metric[data-tone="bad"] .shp-metric-v { color:#f0a89e; }\
  html[data-theme="dark"] .shp-metric[data-tone="wait"] .shp-metric-v { color:#e3b65c; }\
  .shp-slot { display:flex; flex-direction:column; gap:10px; }\
  .shp-slot:empty { display:none; }\
  .shp-where { display:flex; flex-direction:column; gap:8px; padding-top:4px; }\
  .shp-where-row { display:flex; gap:8px; align-items:stretch; }\
  .shp-where-row .shp-select { flex:1; min-width:0; }\
  .shp-where-row .shp-btn { align-self:stretch; white-space:nowrap; }\
  @media (max-width:560px) { .shp-where-row { flex-direction:column; } .shp-where-row .shp-btn,.shp-actions .shp-btn { width:100%; } .shp-store-acts { width:100%; flex-direction:column; } .shp-store-acts .shp-btn { width:100%; } }\
  .shp-store span,.shp-live span { color:var(--n-500); font-size:11.5px; }\
  .shp-store strong,.shp-live strong { color:var(--ink); font-size:14px; overflow-wrap:anywhere; }\
  .shp-select { width:100%; min-height:42px; }\
  .shp-preview { display:flex; flex-direction:column; gap:12px; }\
  .shp-metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(96px,1fr)); gap:8px; }\
  .shp-metric { padding:10px; border:1px solid var(--n-200); border-radius:10px; background:var(--paper-soft); display:flex; flex-direction:column; gap:3px; }\
  .shp-metric strong { font-size:20px; color:var(--ink); }\
  .shp-metric span { font-size:11px; color:var(--n-500); }\
  .shp-warn { padding:10px 12px; border-inline-start:3px solid var(--atlas); background:var(--paper-soft); }\
  .shp-actions { display:flex; flex-wrap:wrap; gap:8px; }\
  .shp-guide { border:1px solid var(--n-200); border-radius:11px; padding:10px 12px; background:var(--paper-soft); color:var(--n-600); font-size:11.5px; }\
  .shp-guide summary { cursor:pointer; color:var(--ink); font-weight:700; }\
  .shp-guide ol,.shp-guide ul { margin:10px 0; padding-inline-start:20px; display:grid; gap:6px; line-height:1.45; }\
  .shp-guide strong { display:block; margin-top:12px; color:var(--ink); }\
  .shp-list { border:1px solid var(--n-200); border-radius:10px; padding:9px 11px; color:var(--n-600); font-size:11.5px; }\
  .shp-list summary { cursor:pointer; color:var(--ink); font-weight:600; }\
  .shp-list div { padding:7px 0; border-top:1px solid var(--n-200); overflow-wrap:anywhere; }\
  .shp-list summary + div { margin-top:8px; }\
  .shp-import-row { display:grid; grid-template-columns:auto 1fr; gap:9px; align-items:start; padding:9px 0; border-top:1px solid var(--n-200); cursor:pointer; }\
  .shp-import-row input { width:17px; height:17px; margin-top:2px; accent-color:var(--atlas); }\
  .shp-import-row span { display:flex; flex-direction:column; gap:3px; min-width:0; }\
  .shp-import-row strong { color:var(--ink); font-size:11.5px; overflow-wrap:anywhere; }\
  .shp-import-row small { color:var(--n-500); font-size:11px; overflow-wrap:anywhere; }\
  .shp-import-row:has(input:disabled) { cursor:not-allowed; opacity:.58; }\
  .shp-import-search { width:100%; margin-top:10px; padding:10px 12px; border:1px solid var(--n-200); border-radius:10px; background:var(--surface); color:var(--ink); font:inherit; }\
  .shp-import-count { display:block; margin:5px 0 3px; color:var(--n-500); text-align:right; }\
  .shp-import-rows { max-height:340px; overflow:auto; }\
  .shp-setup-row { display:grid; grid-template-columns:auto minmax(0,1fr) minmax(120px,160px); gap:10px; align-items:center; }\
  .shp-setup-row>input[type="checkbox"] { width:17px; height:17px; accent-color:var(--atlas); }\
  .shp-setup-row>span { display:flex; flex-direction:column; gap:3px; min-width:0; }\
  .shp-setup-row strong { color:var(--ink); overflow-wrap:anywhere; }\
  .shp-setup-row small { color:var(--n-500); }\
  .shp-setup-row>input[type="number"] { width:100%; padding:9px 10px; border:1px solid var(--n-200); border-radius:9px; background:var(--surface); color:var(--ink); font:inherit; }\
  .shp-ack { display:flex; align-items:flex-start; gap:9px; padding:10px 12px; border:1px solid var(--n-200); border-radius:10px; color:var(--n-600); font-size:11.5px; line-height:1.45; cursor:pointer; }\
  .shp-ack input { width:17px; height:17px; flex:0 0 auto; accent-color:var(--atlas); }\
  @media(max-width:560px){.shp-setup-row{grid-template-columns:auto 1fr}.shp-setup-row>input[type="number"]{grid-column:2}}\
  html[data-theme="dark"] .chl-f-v.is-key { color:var(--mint); }\
  .oz-how { margin:0; padding:0; list-style:none; counter-reset:oz; display:flex; flex-direction:column; gap:6px; font-size:13px; line-height:1.45; color:var(--ink-2,var(--n-600)); }\
  .oz-how li { counter-increment:oz; display:flex; gap:10px; align-items:baseline; }\
  .oz-how li::before { content:counter(oz); flex:0 0 20px; height:20px; border-radius:50%; display:inline-grid; place-items:center; font-size:11.5px; font-weight:600; font-variant-numeric:tabular-nums; background:color-mix(in srgb,var(--atlas) 12%,transparent); color:var(--atlas); transform:translateY(-1px); }\
  .oz-list { display:flex; flex-direction:column; gap:10px; }\
  .oz-link { display:inline; margin:0; padding:0; background:none; color:var(--atlas); font-weight:600; text-decoration:underline; text-underline-offset:2px; }\
  html[data-theme="dark"] .oz-link { color:var(--mint); }\
  .oz-store { border:1px solid color-mix(in srgb,var(--ink) 10%,transparent); border-radius:14px; padding:16px; display:flex; flex-direction:column; gap:14px; background:var(--paper); }\
  html[data-theme="dark"] .oz-store { background:color-mix(in srgb,var(--paper) 6%,transparent); }\
  .oz-side { display:flex; align-items:center; gap:8px; }\
  .oz-chip code { font-family:"JetBrains Mono",ui-monospace,monospace; font-size:11.5px; font-weight:500; }\
  .oz-off { min-height:32px; padding:0 8px; border:0; border-radius:8px; background:none; font:inherit; font-size:13px; font-weight:600; color:var(--danger,#C94A3A); cursor:pointer; }\
  .oz-off:hover { background:color-mix(in srgb,var(--danger,#C94A3A) 8%,transparent); }\
  .oz-off:focus-visible, .oz-go:focus-visible { outline:2px solid color-mix(in srgb,var(--atlas) 45%,transparent); outline-offset:2px; }\
  .oz-glabel { font-size:12px; font-weight:600; color:var(--ink-3,var(--n-500)); margin-bottom:2px; }\
  .oz-head { display:flex; justify-content:space-between; align-items:center; gap:10px; }\
  .oz-head b { font-size:15px; font-weight:600; }\
  .oz-chip { font-size:12px; font-weight:600; padding:4px 10px; border-radius:999px; background:color-mix(in srgb,var(--atlas) 12%,transparent); color:var(--atlas); white-space:nowrap; }\
  .oz-body { display:flex; flex-direction:column; gap:10px; align-items:flex-start; }\
  .oz-grid { display:grid; grid-template-columns:1fr 1.4fr; gap:10px; width:100%; }\
  .oz-f { display:flex; flex-direction:column; gap:5px; font-size:12px; font-weight:600; color:var(--n-600); min-width:0; }\
  .oz-f input { min-height:44px; padding:0 12px; border:1px solid var(--n-200); border-radius:10px; background:color-mix(in srgb,var(--paper) 35%,#FFFDFA); color:var(--ink); font:inherit; font-size:14px; }\
  .oz-f input:focus { border-color:var(--atlas); }\
  html[data-theme="dark"] .oz-f input { background:color-mix(in srgb,var(--paper) 8%,transparent); }\
  .oz-f input:focus-visible, .oz-mode input:focus-visible { outline:2px solid var(--atlas); outline-offset:2px; }\
  .oz-modes { display:flex; flex-direction:column; gap:6px; }\
  .oz-mode { display:flex; align-items:center; gap:9px; min-height:32px; font-size:13px; cursor:pointer; }\
  .oz-mode input { width:17px; height:17px; accent-color:var(--atlas); }\
  .oz-err { font-size:12.5px; font-weight:600; color:var(--danger,#C94A3A); }\
  .oz-err:empty { display:none; }\
  .oz-go { min-height:44px; padding:0 18px; border:0; border-radius:10px; background:var(--atlas); color:var(--paper); font:inherit; font-size:14px; font-weight:600; cursor:pointer; box-shadow:none; }\
  .oz-go:hover { background:var(--riad); }\
  .oz-go[disabled] { opacity:.6; cursor:default; }\
  .oz-safe { margin:0; display:flex; gap:8px; align-items:flex-start; font-size:12px; line-height:1.45; color:var(--ink-3,var(--n-500)); }\
  .oz-safe::before { content:""; flex:0 0 16px; height:16px; margin-top:1px; background:currentColor; -webkit-mask:url(assets/icons/material/lock.svg) center/contain no-repeat; mask:url(assets/icons/material/lock.svg) center/contain no-repeat; }\
  html[data-theme="dark"] .oz-chip { color:var(--mint); }\
  @media(max-width:560px){.oz-grid{grid-template-columns:1fr}}';

  try {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  } catch (_) {}

  window.KiwiChannels = { connect: connect, list: list, shopifyStatus: openShopify };

  /* Shopify is operationally independent from the dashboard's generic action
   * registry. Returning merchant shells have historically loaded that registry
   * too early and silently skipped its integration handlers, leaving a visible
   * Shopify card that does nothing. Own this one exact action here, in capture
   * phase, so OAuth remains reachable even when the optional dashboard helper
   * failed to register. The shared handler stays in place for every other
   * connector and for shells where it loaded normally. */
  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest
      ? event.target.closest('[data-action="integration-connect"][data-channel="shopify"]')
      : null;
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openShopify();
  }, true);

  try {
    var oauth = new URL(window.location.href).searchParams.get('shopify');
    if (oauth) {
      var clean = new URL(window.location.href); clean.searchParams.delete('shopify');
      window.history.replaceState({}, '', clean.pathname + clean.search + clean.hash);
      setTimeout(function () {
        if (oauth === 'connected' || oauth === 'connected-warning') toast(shopStr().done, { type: oauth === 'connected' ? 'success' : 'warn' });
        else toast(shopStr().error, { type: 'warn', desc: shopStr().oauthFail });
        openShopify();
      }, 500);
    }
  } catch (_) {}
})();
