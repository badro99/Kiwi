/* Intitulés de poste propres au commerce, traduits par le propriétaire
 * (Fable, 30 nov. 2026).
 *
 * Les postes de la liste Kiwi ont leur anglais et leur arabe dans
 * profile-ui.js (JOB_FN / JOB_DEPT). Un poste importé ou créé sous un autre
 * métier (« Responsable vitrine », « Chef de rang terrasse ») n'y est pas :
 * il s'affichait en français dans l'écran arabe, dans le planning et dans
 * les exports. Le propriétaire donne ici son nom dans les deux langues, sur
 * la fiche d'un membre qui porte ce poste ; la traduction vaut pour tous les
 * membres qui ont le même intitulé.
 *
 * Stockage : `member.jobLabels = { function: {en, ar, at}, department: {...} }`.
 * Le membre est enregistré entier (member-state.js › diskMembers), donc la
 * traduction suit le document d'équipe vers le serveur et les autres
 * appareils sans clé nouvelle à la racine. La valeur enregistrée reste la
 * clé française : seule la lecture change. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiwiTeamJobLabels = api;
})((/** @type {any} */ (globalThis)).window || null, function () {
  /* The page's window (undefined on the server, which imports this file too). */
  const page = () => (/** @type {any} */ (globalThis)).window;
  const LANGS = ['en', 'ar'];
  const KINDS = [['function', 'fn'], ['department', 'dept']];
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 60);
  const fieldName = (prefix, lang) => prefix + lang.toUpperCase();

  const COPY = {
    fr: { function: (v) => `« ${v} » n'est pas un poste de la liste Kiwi. Donnez-lui un nom en anglais et en arabe : il s'affichera ainsi pour tous les membres qui ont ce poste.`, department: (v) => `« ${v} » n'est pas un service de la liste Kiwi. Son nom en anglais et en arabe vaut pour tout le service.`, same: 'Comme en français' },
    en: { function: (v) => `“${v}” is not on the Kiwi list. Give it an English and an Arabic name and everyone with this title will show it that way.`, department: (v) => `“${v}” is not a Kiwi department. Its English and Arabic names apply to the whole department.`, same: 'Same as French' },
    ar: { function: (v) => `«\u2068${v}\u2069» ليست من وظائف Kiwi. اكتب اسمها بالإنجليزية وبالعربية ليظهر بهما لكل من يشغلها.`, department: (v) => `«\u2068${v}\u2069» ليس من أقسام Kiwi. اسمه بالإنجليزية وبالعربية يسري على القسم كله.`, same: 'كما بالفرنسية' },
  };
  const ENDONYM = { en: 'English', ar: 'العربية' };
  /* Les postes et services de la liste Kiwi, avec leur anglais et leur arabe
     (venus de profile-ui.js le 1er déc. 2026) : le serveur les lit aussi, pour
     que la caisse et l'app employé disent « أمين الصندوق » et non « Caissier »
     (Fable, tour 3). La clé reste le français enregistré. */
  const KIWI_FN = {
    "Agent d'entretien": { en: "Cleaning staff", ar: "عامل نظافة" },
    "Agent de réception": { en: "Reception agent", ar: "عون الاستقبال" },
    "Agent polyvalent": { en: "General staff", ar: "موظف متعدد المهام" },
    "Aide-fleuriste": { en: "Florist assistant", ar: "مساعد بائع الزهور" },
    "Aide-pizzaiolo": { en: "Pizza assistant", ar: "مساعد صانع البيتزا" },
    "Aide-pâtissier": { en: "Pastry assistant", ar: "مساعد الحلواني" },
    "Bagagiste": { en: "Porter", ar: "حامل الأمتعة" },
    "Barbier": { en: "Barber", ar: "حلاق" },
    "Barista": { en: "Barista", ar: "باريستا" },
    "Barman": { en: "Bartender", ar: "نادل البار" },
    "Boulanger": { en: "Baker", ar: "خباز" },
    "Caissier": { en: "Cashier", ar: "أمين الصندوق" },
    "Chauffeur": { en: "Driver", ar: "سائق" },
    "Chauffeur-livreur": { en: "Delivery driver", ar: "سائق توصيل" },
    "Chef de cuisine": { en: "Head chef", ar: "رئيس الطهاة" },
    "Chef de rang": { en: "Head waiter", ar: "رئيس الخدمة" },
    "Chef traiteur": { en: "Catering chef", ar: "طاهي التموين" },
    "Coach sportif": { en: "Fitness coach", ar: "مدرب رياضي" },
    "Coiffeur": { en: "Hairdresser", ar: "مصفف شعر" },
    "Coiffeuse": { en: "Hairdresser", ar: "مصففة شعر" },
    "Coloriste": { en: "Colourist", ar: "أخصائي صبغ الشعر" },
    "Commercial": { en: "Sales representative", ar: "مندوب مبيعات" },
    "Commis": { en: "Kitchen assistant", ar: "مساعد طباخ" },
    "Concierge": { en: "Concierge", ar: "موظف الكونسيرج" },
    "Conseiller": { en: "Advisor", ar: "مستشار" },
    "Conseiller abonnements": { en: "Membership advisor", ar: "مستشار الاشتراكات" },
    "Conseiller liste de mariage": { en: "Wedding registry advisor", ar: "مستشار قوائم الأعراس" },
    "Cuisinier": { en: "Cook", ar: "طباخ" },
    "Détacheur": { en: "Stain specialist", ar: "أخصائي إزالة البقع" },
    "Emballeur": { en: "Packer", ar: "عامل التغليف" },
    "Esthéticienne": { en: "Beautician", ar: "أخصائية تجميل" },
    "Femme de chambre": { en: "Room attendant", ar: "عاملة الغرف" },
    "Fleuriste": { en: "Florist", ar: "بائع الزهور" },
    "Gouvernante": { en: "Head housekeeper", ar: "مشرفة الغرف" },
    "Hôte d'accueil": { en: "Host", ar: "مضيف الاستقبال" },
    "Libraire": { en: "Bookseller", ar: "بائع الكتب" },
    "Livreur": { en: "Delivery rider", ar: "عامل توصيل" },
    "Magasinier": { en: "Stock keeper", ar: "أمين المخزن" },
    "Manager": { en: "Manager", ar: "مدير" },
    "Manucure": { en: "Manicurist", ar: "أخصائية العناية بالأظافر" },
    "Maquilleuse": { en: "Make-up artist", ar: "خبيرة مكياج" },
    "Masseur": { en: "Massage therapist", ar: "مدلّك" },
    "Masseuse": { en: "Massage therapist", ar: "مدلّكة" },
    "Maître d'hôtel": { en: "Maître d'hôtel", ar: "رئيس الصالة" },
    "Opérateur lavage": { en: "Washing operator", ar: "عامل الغسيل" },
    "Personal trainer": { en: "Personal trainer", ar: "مدرب شخصي" },
    "Pharmacien assistant": { en: "Assistant pharmacist", ar: "صيدلي مساعد" },
    "Pharmacien titulaire": { en: "Head pharmacist", ar: "الصيدلي المسؤول" },
    "Pizzaiolo": { en: "Pizza maker", ar: "صانع البيتزا" },
    "Plongeur": { en: "Dishwasher", ar: "غاسل الأواني" },
    "Professeur de cours collectif": { en: "Group class instructor", ar: "مدرب الحصص الجماعية" },
    "Propriétaire": { en: "Owner", ar: "المالك" },
    "Préparateur": { en: "Food preparer", ar: "معدّ الطعام" },
    "Préparateur en pharmacie": { en: "Pharmacy technician", ar: "تقني صيدلة" },
    "Pâtissier": { en: "Pastry chef", ar: "حلواني" },
    "Repasseur": { en: "Presser", ar: "عامل الكي" },
    "Responsable": { en: "Supervisor", ar: "مسؤول" },
    "Responsable commandes": { en: "Orders lead", ar: "مسؤول الطلبيات" },
    "Responsable d'atelier": { en: "Workshop lead", ar: "مسؤول الورشة" },
    "Responsable de production": { en: "Production lead", ar: "مسؤول الإنتاج" },
    "Responsable de shift": { en: "Shift lead", ar: "مسؤول الوردية" },
    "Responsable de tournée": { en: "Route lead", ar: "مسؤول الجولة" },
    "Responsable logistique": { en: "Logistics lead", ar: "مسؤول اللوجستيك" },
    "Responsable réservations": { en: "Reservations lead", ar: "مسؤول الحجوزات" },
    "Retoucheur": { en: "Alterations tailor", ar: "خياط التعديلات" },
    "Réassortisseur": { en: "Shelf stocker", ar: "عامل تعبئة الرفوف" },
    "Réceptionniste": { en: "Receptionist", ar: "موظف الاستقبال" },
    "Serveur": { en: "Waiter", ar: "نادل" },
    "Serveur événementiel": { en: "Event server", ar: "نادل الحفلات" },
    "Shampouineur": { en: "Shampoo assistant", ar: "مساعد غسل الشعر" },
    "Sommelier": { en: "Sommelier", ar: "خبير النبيذ" },
    "Sous-chef": { en: "Sous-chef", ar: "نائب رئيس الطهاة" },
    "Technicien": { en: "Technician", ar: "تقني" },
    "Technicien de maintenance": { en: "Maintenance technician", ar: "تقني الصيانة" },
    "Tourier": { en: "Dough maker", ar: "صانع العجين" },
    "Valet de chambre": { en: "Room attendant", ar: "عامل الغرف" },
    "Veilleur de nuit": { en: "Night porter", ar: "الحارس الليلي" },
    "Vendeur": { en: "Sales assistant", ar: "بائع" },
    "Vendeur conseil": { en: "Sales advisor", ar: "بائع مستشار" },
    "Visual merchandiser": { en: "Visual merchandiser", ar: "منسق العرض" },
    "Équipier": { en: "Team member", ar: "عضو الفريق" },
    "Équipier food truck": { en: "Food truck crew", ar: "عضو طاقم شاحنة الطعام" },
    "Équipier polyvalent": { en: "All-round crew", ar: "عضو فريق متعدد المهام" },
  };
  const KIWI_DEPT = {
    "Accueil": { en: "Welcome desk", ar: "الاستقبال" },
    "Atelier": { en: "Workshop", ar: "الورشة" },
    "Atelier floral": { en: "Floral studio", ar: "ورشة الزهور" },
    "Bar": { en: "Bar", ar: "البار" },
    "Barbier": { en: "Barbering", ar: "الحلاقة" },
    "Caisse": { en: "Till", ar: "الصندوق" },
    "Coaching": { en: "Coaching", ar: "التدريب" },
    "Coiffure": { en: "Hair", ar: "تصفيف الشعر" },
    "Coloration": { en: "Colour", ar: "صبغ الشعر" },
    "Commandes": { en: "Orders", ar: "الطلبيات" },
    "Commercial": { en: "Business development", ar: "التطوير التجاري" },
    "Comptoir": { en: "Counter", ar: "منضدة البيع" },
    "Cours collectifs": { en: "Group classes", ar: "الحصص الجماعية" },
    "Cuisine": { en: "Kitchen", ar: "المطبخ" },
    "Direction": { en: "Leadership", ar: "الإدارة العامة" },
    "Emballage": { en: "Packing", ar: "التغليف" },
    "Entretien": { en: "Cleaning", ar: "النظافة" },
    "Esthétique": { en: "Beauty", ar: "التجميل" },
    "Four": { en: "Oven", ar: "الفرن" },
    "Fournil": { en: "Bakehouse", ar: "المخبز" },
    "Liste de mariage": { en: "Wedding registry", ar: "قوائم الأعراس" },
    "Livraison": { en: "Delivery", ar: "التوصيل" },
    "Logistique": { en: "Logistics", ar: "اللوجستيك" },
    "Maintenance": { en: "Maintenance", ar: "الصيانة" },
    "Management": { en: "Management", ar: "الإدارة" },
    "Manucure": { en: "Nails", ar: "العناية بالأظافر" },
    "Massage": { en: "Massage", ar: "التدليك" },
    "Opérations": { en: "Operations", ar: "العمليات" },
    "Plonge": { en: "Dish room", ar: "غسل الأواني" },
    "Production": { en: "Production", ar: "الإنتاج" },
    "Préparation": { en: "Preparation", ar: "التحضير" },
    "Pâtisserie": { en: "Pastry", ar: "الحلويات" },
    "Rayons": { en: "Shop floor", ar: "الرفوف" },
    "Repassage": { en: "Pressing", ar: "الكي" },
    "Restauration": { en: "Food and beverage", ar: "المطعم" },
    "Retouches": { en: "Alterations", ar: "التعديلات" },
    "Réception": { en: "Front desk", ar: "مكتب الاستقبال" },
    "Réservations": { en: "Reservations", ar: "الحجوزات" },
    "Salle": { en: "Dining room", ar: "القاعة" },
    "Service": { en: "Service", ar: "الخدمة" },
    "Stock": { en: "Stock", ar: "المخزون" },
    "Tournée": { en: "Route", ar: "الجولة" },
    "Vente": { en: "Sales", ar: "المبيعات" },
    "Vitrine": { en: "Display", ar: "الواجهة" },
    "Étages": { en: "Housekeeping", ar: "الطوابق" },
  };
  /* La ligne Kiwi d'un intitulé : service d'abord pour `kind === 'dept'`, sinon fonction. */
  const kiwiRow = (value, kind) => { const k = String(value == null ? '' : value); return (kind === 'dept' ? KIWI_DEPT[k] || KIWI_FN[k] : KIWI_FN[k] || KIWI_DEPT[k]) || null; };


  /* Lit les champs du formulaire. Un champ absent (poste de la liste Kiwi,
     donc pas de champ) garde la traduction déjà posée tant que l'intitulé
     n'a pas changé. Un champ vidé alors qu'il montrait un nom (le sien ou
     celui d'un autre membre) s'enregistre vide et daté : sans cela, la copie
     d'un autre membre revenait aussitôt (Fable, 1 déc. 2026). */
  function fromForm(data, prev, now, byVenue) {
    const out = {};
    KINDS.forEach(([kind, prefix]) => {
      const value = clean(data && data[kind]);
      const shownFor = data && data[prefix + 'LabelsFor'];
      const old = prev && prev.jobLabels && prev.jobLabels[kind];
      /** @type {any} */
      let row = null;
      if (shownFor != null && clean(shownFor) === value && value) {
        row = {};
        LANGS.forEach((lang) => {
          const v = clean(data[fieldName(prefix, lang)]);
          if (v) row[lang] = v;
          else if ((old && clean(old[lang])) || lookup(value, kind === 'department' ? 'dept' : '', lang, byVenue)) row[lang] = '';
        });
        const changed = !old || LANGS.some((lang) => (old[lang] || '') !== (row[lang] || ''));
        if (Object.keys(row).length) row.at = changed ? (now || Date.now()) : (old.at || 0);
        else row = null;
      } else if (old && value && prev && clean(prev[kind]) === value) {
        row = old;
      }
      if (row) out[kind] = row;
    });
    return Object.keys(out).length ? out : null;
  }

  /* Le champ à poser sur le membre construit (`{}` quand il n'y a rien, pour
     qu'un membre sans poste maison garde exactement sa forme d'avant). */
  function member(data, prev) {
    const labels = fromForm(data, prev);
    return labels ? { jobLabels: labels } : {};
  }

  /* Cherche, dans toute l'équipe, la traduction la plus récente de cet
     intitulé. `kind` vaut 'dept' pour un service, sinon une fonction ; on
     essaie ensuite l'autre famille, comme jobName le fait avec la liste Kiwi. */
  function lookup(value, kind, lang, byVenue) {
    const key = clean(value);
    if (!key || !lang || lang === 'fr' || LANGS.indexOf(lang) < 0) return '';
    const venues = byVenue || (page() && page().__kiwiTeamV2 && page().__kiwiTeamV2.byVenue) || {};
    const order = kind === 'dept' ? ['department', 'function'] : ['function', 'department'];
    for (const field of order) {
      /* Le nom le plus récent dans cette langue, un nom vidé compris. */
      let best = '', at = -1;
      Object.keys(venues).forEach((venue) => (Array.isArray(venues[venue]) ? venues[venue] : []).forEach((m) => {
        if (!m || clean(m[field]) !== key) return;
        const row = m.jobLabels && m.jobLabels[field];
        if (row && Object.prototype.hasOwnProperty.call(row, lang) && (+row.at || 0) >= at) { best = clean(row[lang]); at = +row.at || 0; }
      }));
      if (at >= 0) return best;
    }
    return '';
  }

  /* Les champs « nom en anglais / en arabe » sous Fonction et Service, pour
     un intitulé que la liste Kiwi ne traduit pas. Rien du tout sinon. */
  function fields(opts) {
    const { m, lang, labels, esc, known } = opts;
    const copy = COPY[lang] || COPY.fr;
    const blocks = KINDS.map(([kind, prefix]) => {
      const value = clean(m && m[kind]);
      if (!value || known(value, kind)) return '';
      const saved = (m.jobLabels && m.jobLabels[kind]) || {};
      const pick = (l) => saved[l] || lookup(value, kind === 'department' ? 'dept' : '', l) || '';
      const inputs = LANGS.map((l) => `<label class="kt-ed-f" data-f="${prefix}${l.toUpperCase()}">
          <span class="kt-ed-l">${esc(labels[kind])} · ${esc(ENDONYM[l])}</span>
          <input class="kt-ed-in" name="${fieldName(prefix, l)}" lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}" maxlength="60" autocomplete="off" value="${esc(pick(l))}" placeholder="${esc(copy.same)}">
        </label>`).join('');
      return `<div class="kt-ed-joblabels" data-kt-joblabels="${kind}">
        <input type="hidden" name="${prefix}LabelsFor" value="${esc(value)}">
        <p class="kt-ed-hint kt-ed-wide">${esc(copy[kind](value))}</p>
        <div class="kt-ed-grid">${inputs}</div>
      </div>`;
    }).join('');
    return blocks;
  }

  /* « Autre… » au bout des listes Fonction et Département (Fable, 1 déc. 2026) :
     les listes étaient fermées, un intitulé hors liste ne pouvait venir que d'un
     import. Le propriétaire l'écrit ici, avec ses noms anglais et arabe ; à
     l'enregistrement, l'intitulé écrit devient la clé, comme un intitulé
     importé, et rejoint la liste des fiches suivantes (shopTitles). Un intitulé
     qui existe déjà (« caissier », « Chef de Rang ») reprend la clé existante,
     sans nom maison pour un intitulé de la liste Kiwi (tour 3). */
  const OTHER = '__kt_other';
  const OTHER_COPY = {
    fr: { option: 'Autre…', function: { title: 'Nouveau poste', ph: 'ex. Chef de rang terrasse', hint: 'Écrivez le poste tel qu\'il doit s\'afficher en français, puis son nom en anglais et en arabe. Il vaudra pour tous les membres qui l\'ont et rejoindra la liste.' }, department: { title: 'Nouveau service', ph: 'ex. Terrasse', hint: 'Écrivez le service tel qu\'il doit s\'afficher en français, puis son nom en anglais et en arabe. Il vaudra pour toute l\'équipe et rejoindra la liste.' } },
    en: { option: 'Other…', function: { title: 'New title', ph: 'e.g. Terrace head waiter', hint: 'Type the title as it should read in French, then its English and Arabic names. It applies to everyone who holds it and joins the list.' }, department: { title: 'New department', ph: 'e.g. Terrace', hint: 'Type the department as it should read in French, then its English and Arabic names. It applies to the whole team and joins the list.' } },
    ar: { option: 'أخرى…', function: { title: 'وظيفة جديدة', ph: 'مثال: Chef de rang terrasse', hint: 'اكتب اسم الوظيفة كما يظهر بالفرنسية، ثم اسمها بالإنجليزية وبالعربية. سيظهر بهذا الاسم لكل من يشغلها، ويُضاف إلى القائمة.' }, department: { title: 'قسم جديد', ph: 'مثال: Terrasse', hint: 'اكتب اسم القسم كما يظهر بالفرنسية، ثم اسمه بالإنجليزية وبالعربية. سيظهر بهذا الاسم للفريق كله، ويُضاف إلى القائمة.' } },
  };
  const otherCopy = (lang) => OTHER_COPY[lang] || OTHER_COPY.fr;
  const PREFIX = { function: 'fn', department: 'dept' };
  const otherOption = (lang) => `<option value="${OTHER}">${otherCopy(lang).option}</option>`;
  function otherFields(opts) {
    const { lang, esc } = opts;
    const kind = opts.kind === 'department' ? 'department' : 'function';
    const c = otherCopy(lang)[kind], px = PREFIX[kind] + 'Other';
    const input = (name, l, label, ph) => `<label class="kt-ed-f${l ? '' : ' kt-ed-wide'}" data-f="${name}">
          <span class="kt-ed-l">${esc(label)}</span>
          <input class="kt-ed-in" name="${name}"${l ? ` lang="${l}"` : ''} dir="${l === 'ar' ? 'rtl' : l === 'en' ? 'ltr' : 'auto'}" maxlength="60" autocomplete="off"${ph ? ` placeholder="${esc(ph)}"` : ''}>
          ${l ? '' : `<span class="kt-ed-err" data-err-for="${name}" id="kt-ed-err-${name}" hidden></span>`}
        </label>`;
    return `<div class="kt-ed-joblabels" data-kt-joblabels-other="${kind}" hidden>
        <p class="kt-ed-hint kt-ed-wide">${esc(c.hint)}</p>
        <div class="kt-ed-grid">${input(px, '', c.title, c.ph)}${input(px + 'EN', 'en', c.title + ' · ' + ENDONYM.en, '')}${input(px + 'AR', 'ar', c.title + ' · ' + ENDONYM.ar, '')}</div>
      </div>`;
  }
  /* Comparaison sans casse, accents ni espaces en trop : « chef de rang » est « Chef de Rang ». */
  const fold = (v) => clean(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const teamMembers = () => {
    const venues = (page() && page().__kiwiTeamV2 && page().__kiwiTeamV2.byVenue) || {};
    return Object.keys(venues).reduce((all, k) => all.concat(Array.isArray(venues[k]) ? venues[k] : []), []);
  };
  /* L'intitulé existant qui s'écrit pareil : la liste Kiwi d'abord, puis ceux de l'équipe. */
  function canonical(title, kind, members) {
    const want = fold(title);
    if (!want) return '';
    const kiwi = Object.keys(kind === 'department' ? KIWI_DEPT : KIWI_FN).find((k) => fold(k) === want);
    if (kiwi) return kiwi;
    const shop = (members || teamMembers()).map((m) => m && clean(m[kind])).find((v) => v && fold(v) === want);
    return shop || clean(title);
  }
  /* « Autre… » laissé vide sur Département : rien ne s'enregistre en silence
     (le service d'un membre existant se viderait). [champ, message] ou null.
     La Fonction a déjà son erreur (obligatoire). */
  const EMPTY_DEPT = { fr: 'Écrivez le nom du service, ou choisissez-en un dans la liste.', en: 'Type the department name, or pick one from the list.', ar: 'اكتب اسم القسم، أو اختر واحدًا من القائمة.' };
  function emptyOther(data, lang) {
    if (!data || data.department !== OTHER || clean(data.deptOther)) return null;
    return ['deptOther', EMPTY_DEPT[lang] || EMPTY_DEPT.fr];
  }
  /* Le formulaire lu à l'enregistrement : « Autre… » devient l'intitulé écrit,
     ou l'intitulé existant qui s'écrit pareil. */
  function resolve(data, members) {
    if (!data) return data;
    Object.keys(PREFIX).forEach((kind) => {
      if (data[kind] !== OTHER) return;
      const px = PREFIX[kind];
      const title = canonical(data[px + 'Other'], kind, members);
      data[kind] = title;
      if (title && kiwiRow(title, kind === 'department' ? 'dept' : '')) { delete data[px + 'LabelsFor']; delete data[px + 'EN']; delete data[px + 'AR']; return; }
      data[px + 'LabelsFor'] = title;
      data[px + 'EN'] = clean(data[px + 'OtherEN']);
      data[px + 'AR'] = clean(data[px + 'OtherAR']);
    });
    return data;
  }
  /* La liste Kiwi, puis les intitulés que ce commerce a créés, une fois chacun. */
  function shopTitles(listed, members, kind) {
    const field = kind === 'department' ? 'department' : 'function';
    const out = (listed || []).slice(), seen = new Set(out.map(fold));
    (members || []).forEach((m) => { const v = m && clean(m[field]); if (v && !seen.has(fold(v))) { seen.add(fold(v)); out.push(v); } });
    return out;
  }
  /* Choisir « Autre… » ouvre les trois champs et met le curseur sur l'intitulé ;
     un intitulé déjà nommé ailleurs reprend ses noms tant qu'on ne les a pas touchés. */
  const doc = page() && page().document;
  if (doc) {
    const kindOf = (sel) => (sel.matches('[data-kt-function]') ? 'function' : sel.name === 'department' ? 'department' : '');
    doc.addEventListener('change', (e) => {
      const sel = e.target;
      if (!sel || !sel.matches || !sel.form) return;
      const kind = kindOf(sel);
      const box = kind && sel.form.querySelector(`[data-kt-joblabels-other="${kind}"]`);
      if (!box) return;
      const on = sel.value === OTHER;
      box.hidden = !on;
      if (on) setTimeout(() => { const t = box.querySelector(`[name="${PREFIX[kind]}Other"]`); if (t) t.focus(); }, 0);
    });
    /* « Autre… » sans intitulé : la fiche signale « Fonction » ; le champ vide
       est l'intitulé, c'est lui qui prend le message et le curseur. Ce clic
       passe après celui de la fiche (interactive.js écoute plus tôt). */
    doc.addEventListener('click', (e) => {
      if (!e.target.closest || !e.target.closest('[data-action="kt-submit-member"]')) return;
      setTimeout(() => {
        const form = doc.querySelector('.kt-ed-modal [data-kt-form]');
        const sel = form && form.querySelector('[data-kt-function]');
        const title = form && form.querySelector('[name="fnOther"]');
        const err = form && form.querySelector('[data-err-for="fnOther"]');
        const was = form && form.querySelector('[data-err-for="function"]');
        if (!sel || !title || !err || sel.value !== OTHER || clean(title.value) || sel.getAttribute('aria-invalid') !== 'true') return;
        err.replaceChildren(...(was ? [...was.childNodes] : []));
        err.hidden = false;
        title.setAttribute('aria-invalid', 'true');
        title.setAttribute('aria-describedby', err.id);
        [sel, sel.closest('.kiwi-select') && sel.closest('.kiwi-select').querySelector('.kiwi-select-trigger')].forEach((x) => { if (x) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); } });
        if (sel.closest('.kiwi-select')) sel.closest('.kiwi-select').classList.remove('is-invalid');
        if (was) was.hidden = true;
        try { title.scrollIntoView({ block: 'center' }); title.focus({ preventScroll: true }); } catch (_) {}
      }, 0);
    });
    doc.addEventListener('input', (e) => {
      const el = e.target;
      const m = el && el.name && /^(fn|dept)Other(EN|AR)?$/.exec(el.name);
      if (!m) return;
      if (m[2]) { el.dataset.touched = '1'; return; }
      if (el.getAttribute('aria-invalid')) { const er = el.parentNode.querySelector(`[data-err-for="${el.name}"]`); el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); if (er) { er.textContent = ''; er.hidden = true; } }
      const box = el.closest('[data-kt-joblabels-other]');
      const kind = m[1] === 'dept' ? 'dept' : '';
      LANGS.forEach((l) => {
        const f = box && box.querySelector(`[name="${m[1]}Other${l.toUpperCase()}"]`);
        if (!f || f.dataset.touched) return;
        const key = canonical(el.value, kind ? 'department' : 'function');
        const row = kiwiRow(key, kind);
        f.value = (row && row[l]) || lookup(key, kind, l);
      });
    });
  }

  return Object.freeze({ fromForm, member, lookup, fields, otherOption, otherFields, resolve, emptyOther, shopTitles, canonical, kiwiRow, KIWI_FN, KIWI_DEPT, OTHER });
});
