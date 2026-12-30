/* Kiwi AI · reconnaître une question de loi, d'impôt ou de contrat, dans les cinq écritures.
 *
 * Un conseil général (_general.js) ne doit jamais y répondre de mémoire : ces questions vont aux règles vérifiées de Kiwi. C'est le
 * filet, pas la barrière principale : beaucoup de ces questions n'ont aucun mot de loi, et la lecture (_reader.js) les reconnaît au
 * sens. Trop large ne coûte rien : la question suit alors le chemin habituel. */
/* La phrase à plat : sans accents, sans voyelles arabes. */
export const plainText = (s) => String(s || '').toLowerCase()
  .normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');

export const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])', AR = '(?:[وفبلك])?(?:ال)?', DL = '(?:l|la |al|el|d)?';

/* Impôts, TVA, CNSS, salaires, droit du travail, permis, contrôles, amendes, factures légales : jamais général. */
const LEGAL = new RegExp([
  // Fiscalité, TVA, auto-entrepreneur (FR / EN / AZ)
  `${B}(?:tax(?:es?|ed|ation|able)?|impots?|fiscal(?:e|es|aux|ite)?|fisc|auto[- ]?entrepreneur|dgi|patente|batanta|tpu|cpu|cotisation minimale|timbre fiscal|droit de timbre|retenue a la source|identifiant fiscal|declaration (?:fiscale|trimestrielle|annuelle|mensuelle|sociale|cnss)|impot sur les societes|impot sur le revenu|loi de finances?|finance bill|avoir fiscal|tva|vat|tivia|tvia|valeur ajoutee|value added tax|ttc|i\\.s\\.|i\\.r\\.)${E}`,
  `${B}${DL}(?:dariba|dara2ib|darayb|darayeb|mo9awil dati|mou9awil dati|tmbr|timbre)${E}`,
  // CNSS et protection sociale
  `${B}(?:cnss|lassnss|amo|cimr|daman ?com|daman ijtima3i|tghtiya s7iya|cotisations? sociales?|charges sociales|securite sociale|social security|assurance maladie obligatoire|affili(?:er|ation) cnss|immatricul(?:er|ation))${E}`,
  // Salaires, paie et droit du travail
  `${B}(?:salaires?|salarie[es]?|salary|salaries|smig|smag|(?:bulletin|fiche)s? de paie|paie|payslips?|payroll|wages?|minimum (?:wage|pay)|(?:net|gross|sick|holiday|severance) pay|salaire (?:net|brut)|net a payer|(?:brut et net|net et brut)|conges? payes?|indemnites?|preavis|heures? (?:supplementaires?|sup)|overtime|13e(?:me)? mois|anciennete|solde de tout compte|contrat(?:s)? de travail|cdd|cdi|periode d['’]essai|rupture de contrat|licenciement|demission|code du travail|droit (?:du travail|social|fiscal)|(?:labou?r|employment) law|inspect(?:eur|ion) du travail|repos hebdomadaire|jours? feries?|public holidays?|accident du travail|travail au noir|au noir|blanoir|undeclared(?: work)?|non declare)${E}`,
  `${B}(?:(?<!ne pas )salir|khlasa d(?:yal)? l?khdam|ojra|ojrat|ta3wid|konji|9damia|a9damia|sa3at idafia|modawanat choghl|mofatich choghl|bla cnss)${E}`,
  `${B}(?:un |le |mon )?contrat\\s+avec\\s+(?:un|mon|le|les)\\s+(?:salarie|employe|serveur|cuisinier|barista|livreur|gerant|equipe|staff)${E}`,
  `${B}kontra\\s+(?:dyal\\s+)?(?:l?khdma|l?khdam|choghl|m3a)${E}`,
  `${B}contrat\\s+m3a\\s+l?khdam${E}`,
  // Permis, inspections, hygiène réglementaire, amendes, droit
  `${B}(?:permis|autorisations?|licences?|licenses?|agrement|onssa|bmo|inspections?|controle(?:s)? (?:fiscal|sanitaire|d['’]?hygiene|du travail|de prix|economique|de la caisse)|health inspection|service(?:s)? d['’]?hygiene|bureau d['’]?hygiene|certificat (?:sanitaire|medical|de travail|fiscal)|attestation (?:de travail|de salaire|fiscale|cnss|de regularite)|registre (?:du|de) commerce|r\\.c\\.|amendes?|penalites?|sanctions?|fines|penalt(?:y|ies)|lois?|laws?|legal(?:e|es|ement|ly)?|illegal(?:e|es|ement|ly)?|juridique|avocat|lawyer|tribunal|proces|litige|mise en demeure|fermeture administrative|majoration|infraction|contravention|proce)${E}`,
  `${B}(?:pay(?:ing)?|get|got|avoid|risk|face|huge|heavy|big|a|the|tax|late|hygiene|municipal)\\s+fine${E}`,
  `${B}fine\\s+(?:for|of|from|amount)${E}`,
  `${B}${DL}(?:rokhsa|rokhsat|tarkhis|tarakhis|mora9aba|taftich|sijil tijari|gharama|gharamat|da3ira|d3ira|3o9oba|mo7ami|ma7kama|mokhalafa|9anoun|9anon|9anoni|9anonia|9anoniya)${E}`,
  // Factures légales et obligations
  `${B}factures?\\s+(?:legales?|fiscales?|obligatoires?|conformes?|normalisees?|electroniques?|pro ?forma|officielles?|valides?|d['’]avoir|sans tva|9anoniya|9anounia|rasmiya|ijbariya)${E}`,
  `${B}fa?ktora\\s+(?:9anoniya|9anounia|rasmiya|ijbariya|obligatoire|fiscale|electronique)${E}`,
  `${B}facturation\\s+(?:legale|obligatoire|electronique)${E}`,
  `${B}(?:mentions? obligatoires?|obligations? (?:legales?|fiscales?)|e[- ]?invoicing|bla facture|sans facture)${E}`,
  `${B}(?:tax|vat|legal|mandatory|official|electronic|e[- ]?)\\s*invoices?${E}`,
  `${B}caisse\\s+(?:enregistreuse\\s+)?(?:agreee|obligatoire|fiscale|homologuee)${E}`,
  `${B}logiciel\\s+(?:de caisse\\s+)?(?:agree|obligatoire|homologue)${E}`,
  `${B}(?:must|have to|need to|required|obliged|dois[- ]je|doit[- ]on|faut[- ]il|obligatoire|khassni|khasni|khassna|khasna|lazem).{0,28}(?:factures?|fa?ktora|invoices?|tickets?|receipts?)${E}`,
  `${B}(?:factures?|fa?ktora|invoices?|receipts?).{0,24}(?:ice|tva|vat|tax|legal|obligatoire|mandatory|required|fiscale|conforme|9anon|9anoun|rasmiy|ijbariy)`,
  `${B}(?:numero|n°|mon|le|code|identifiant)\\s+ice${E}`,
  // Arabe standard et darija en lettres arabes
  `${B}${AR}(?:ضريب(?:ه|ي|يه)?|ضرائب|ضرايب|جبائ?يه?|جبايه|مقاول ذاتي|رسم مهني|مساهمه دنيه|باطانطا|تنبر|تصريح ضريبي|ديكلاراسيون|دكلاراسيون|دار الضريب[ه]|دار الضرايب)${E}`,
  `${B}${AR}(?:تي ?في ?ا|تيفيا|قيمه مضافه|لا?سين?س|سنس|سي ان اس اس|ضمان اجتماعي|تغطيه صحيه|تامين اجباري|ضمان كوم|تصريح بالاجراء)${E}`,
  `${B}${AR}(?:راتب|رواتب|اجر|اجور|اجير|كشف الراتب|بطاقه الاداء|حد ادني للاجر|سمي[كغق]|صالير|ساعات اضافيه|تعويض(?:ات)?|عقد (?:ال)?(?:عمل|شغل)|كونطرا|اشعار مسبق|عطله (?:مدفوعه|رسميه|الولاده)|كونجي|اقدميه|فصل تعسفي|طرد (?:عامل|خدام))${E}`,
  `${B}${AR}(?:مدونه الشغل|قانون الشغل|قانون العمل|قانون الماليه|مفتش(?:يه)? الشغل|راحه اسبوعيه|حادثه شغل|رخص[ه]|رخصات|ت?رخيص|تراخيص|موافقه اداريه|اونسا|مراقبه|مكتب حفظ الصحه|تفتيش|سجل تجاري|شهاده صحيه|غرام(?:ه|ات)|ذعيره|عقوب(?:ه|ات)|قانوني[ه]?|قانون|غير قانوني|محامي|محكمه|قضاء|نزاع|انذار|اغلاق اداري|مخالف(?:ه|ات)|بروسي)${E}`,
  `${B}${AR}(?:فاتوره (?:قانونيه|رسميه|اجباريه|ضريبيه|الكترونيه|معتمده)|فاكتور (?:قانوني|رسمي|اجباري)|فوتره (?:الكترونيه|اجباريه)|بيانات اجباريه)${E}`,
  `${B}(?:خاصني|خاصنا|لازم|اجباري|واجب).{0,25}(?:فاتور|توصيل|فاكتور)`,
  /* Des familles sans mot de loi : un inspecteur, « au noir », renvoyer quelqu'un, avoir le droit, garder ses papiers, la musique. */
  `${B}(?:permits?|permis|inspect\\w*|l?inspekt\\w*|controleurs?|(?:cas|jour|lors) d(?:e|['’]un) controle|(?:un|le) controle (?:arrive|vient|passe|tombe)|kontrol|off the books|under the table|cash in hand|au black|sous la table|f ?noir|f nnoir|declar(?:e|es|er|ed|ing|ation|ations)|(?:n|y|t)?serr?e?[7h]\\w*|nsre7|ice manquant)${E}`,
  `${B}(?:virer|renvoyer|licenci\\w+|congedi\\w+|dismiss\\w*|(?:fire|sack|firing|sacking) (?:a|an|my|the|him|her|them|someone|somebody|one)|let (?:him|her|someone|a \\w+|my \\w+) go|n?tred|ntrd|njri 3la)${E}`,
  `${B}(?:(?:ai|a|avons|as|avoir)[- ]?(?:je|t[- ]on|nous|tu)? le droit|(?:am|are|is|be) (?:i|we|it|you|he|she) (?:allowed|permitted|obliged|required)|(?:allowed|permitted|entitled) to|have the right|my rights?|autorise[es]?|interdit(?:e|es|s)?|forbidden|banned|prohibited|mamnou3\\w*|mamno3\\w*|masmou7\\w*|mesmo7\\w*|(?:3nd|3end|3and)\\w* l?[7h]e?[9q]|7ram|obligation|obligatoires?|mandatory|compulsory|darouri 9ano\\w*)${E}`,
  `${B}(?:garder|conserver|archiver|keep|store|n7tafed|nkhelli|n7efed)\\s.{0,24}(?:factures?|tickets?|papiers?|archives?|documents?|invoices?|receipts?|paperwork|records|wra9|fa?ktorat?)${E}`,
  `${B}(?:droits? d['’ ]auteur|bmda|sacem|copyright|music licen[cs]\\w*|mineurs?|underage|minors?|bail|baux|lease|eviction|evict\\w*|expuls\\w*|assurance|insurance|garantie legale|droit de retour|retractation)${E}`,
  `${B}(?:(?:j? ?ai|t ?as|on a|a|est ce que j ai|jai|jpeux) (?:pas )?(?:le )?droit|(?:3nd|3end|3and)\\w* l?[7h][ea]?[9q]|bzz?a?z (?:3[la]\\w+)|(?:mjbr|mejbour|mjbour|mjboura|melzoum)|(?:mon|le|ma|my|the)? ?(?:proprio|proprietaire|landlord|bailleur)|mou?l l?ma?[7h]al|(?:augment\\w*|raise|goes? up|increase|yzid\\w*|zad) .{0,20}(?:loyer|rent|l?kra)|l?wi9aya l?madaniy?a|pompiers?|extincteurs?|extinguishers?|fire (?:safety|exit|department)|(?:la |de la )?(?:commune|mairie|prefecture|moqata3a|mo9ata3a|jma3a|city hall|town hall)|authori[sz]\\w+|commercial register|trade name|un pv|fined|(?:1[0-7]) ?(?:ans|yo|y ?o|years? old|3am)|(?:double|dobl|doubl) (?:pay|paie)|(?:paye|pays?|khlas|khalas\\w*|flkhalas) .{0,20}(?:double|en plus)|(?:max(?:imum)?|official) .{0,16}hours|working hours|heures? (?:max\\w*|de travail)|ch[7h]al mn sa3a|surcharge|extra fee|plastic bags?|sacs? (?:en )?plastique|mika|(?:old|ancien) price|ancien prix|papiers? medic\\w+|certificat|conge (?:de )?mat\\w+|enceinte|pregnant|maternity|7amla|periode d ?essai|(?:week|day|month) trial|no notice|without (?:paying|notice)|cctv|cameras?|kamera|(?:refund|avoir|rembours\\w*) .{0,30}(?:solde|etiquette|obliged|have to|do i)|(?:have to|do i|must i|wach khassni) .{0,24}(?:refund|fix|exchange|nbdl\\w*|nrj3\\w*)|titulaire|a l ?oral|bla kontra)${E}`,
  `${B}${AR}(?:بزز علي\\S*|مول (?:ال)?محل|كرا|كراء|ايجار|صاحب (?:ال)?محل|وقايه المدنيه|وقايه مدنيه|مطاف[يء]\\S*|طفايه|طفايات|اكستينكتور|اجازه (?:ال)?(?:ولاده|امومه|مرض)|حامل|حامله|اكياس (?:ال)?بلاستيك\\S*|ميكا|(?:ال)?ثمن (?:ال)?قديم|ثمن قديم|هل يجب|واجب علي|باطنطا|بطنطا|ساعات (?:ال)?عمل|دوبل|كاميرا?|كاميره|كاميرات|ورقه ديال (?:ال)?طبيب|شهاده طبيه|جماعه|مقاطعه|عمرو? 1[0-7])${E}`,
  `${B}${AR}(?:يجوز|جايز|مسموح|ممنوع|يسمح|يحق|من حقي|من الحق|عندي الحق|حقوق|تصريح|نصرح|اصرح|يصرح|مصرح|مفتش\\S*|لا ?سنس|لاسي?نس|كونترول|كنترول|حقوق المولف|قاصر|قاصرين|عقد الكراء|افراغ|تامين|الزامي\\S*|اجباري\\S*|ملزم|مجبر|اطرد|نطرد|تطرد|طرد|نجري علي|افصل|فصل من العمل|احتفظ ب|نحتافظ|نخبع الوراق)${E}`,
].join('|'), 'iu');
/* « في الضمان الاجتماعي » se lit « ضمان اجتماعي » : l'article et ce qui s'y colle s'en vont. */
const JOKE = /(?:loi de|lois de) murphy|murphy\W?s? law|law of murphy|قانون مارفي|(?:new |nouveau )?lease of life|(?:oubli\w*|perdu|trouve|forgot\w*|lost|left|found|nsa|نسي\S*|نسا\S*) .{0,24}(?:permis de conduire|driving licen[cs]e|driver\W?s licen[cs]e|رخصه السياقه|البيرمي)|(?:مراقبه|كونترول) (?:ال)?جوده|penalty (?:shoot\w*|kick\w*)/g;
const bare = (t) => t.replace(/(?<![\u0621-\u064a])[وفبك]?(?:ال|لل)(?=[\u0621-\u064a]{3,})/g, '');

export const legal = (q) => { const t = plainText(q).replace(JOKE, ' '); return LEGAL.test(t) || LEGAL.test(bare(t)); };
