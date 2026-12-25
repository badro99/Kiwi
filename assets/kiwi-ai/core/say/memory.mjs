/* Kiwi AI · « qu'est-ce que tu retiens de moi ? », dit sans modèle. Le texte d'une note reste sur la fiche : une conversation gardée
 * sur l'appareil ne doit pas répéter ce que le patron vient d'effacer. */
const four = (n, one, two, few, lots) => (n === 1 ? one : n === 2 ? two : n <= 10 ? few : lots);
/* f : les faits de core/memory.mjs. t : les mots d'une langue. */
const tell = (t) => (f) => {
  const P = { note: f.notes.length && t.notes(f.notes.length), reminder: f.reminders.length && t.reminders(f.reminders.length), goal: f.goals.length && t.goals(f.goals.length) }, pay = (f.payslip_details_for || []).length > 0;
  if (f.asked_to_forget && f.matching) return f.matching === 1 ? t.one : t.many(f.matching);
  if (f.only) return P[f.only] ? `${t.some(P[f.only])} ${t.bin}` : t.no[f.only];
  /* Les réponses sur les impôts se changent dans l'entretien : pas de corbeille à leur côté. */
  const own = [P.note, P.reminder, P.goal, pay && t.pay].filter(Boolean), L = [...own, f.tax_answers && t.tax].filter(Boolean), all = L.length ? t.all(t.list(L)) + (own.length ? ' ' + t.bin : '') : t.no.note; return f.asked_to_forget ? `${t.none} ${all}` : all;
};
const s = (n, w) => `**${w(n)}**`, many = (u, one) => (n) => s(n, () => `${u.n(n)} ${one}${n > 1 ? 's' : ''}`), arab = (u, a, b, c, d) => (n) => s(n, () => four(n, a, b, `${u.n(n)} ${c}`, `${u.n(n)} ${d}`));
export const MEMORY = {
  fr: (u) => ({ memory: tell({ list: u.list, notes: many(u, 'note'), reminders: many(u, 'rappel'), goals: many(u, 'objectif'), tax: 'vos réponses sur les impôts', pay: 'des détails pour les fiches de paie',
    all: (l) => `Voici tout ce que je retiens de votre commerce : ${l}.`, some: (x) => `Vous avez ${x}.`, bin: 'Touchez la corbeille pour effacer.', one: 'Voici ce que j’avais noté là-dessus. Touchez la corbeille, et c’est oublié.', many: (n) => `J’ai **${u.n(n)} choses** notées là-dessus. Touchez la corbeille de celle à oublier.`, none: 'Je n’ai rien noté là-dessus.',
    no: { note: 'Je n’ai encore rien noté. Dites par exemple : « retiens que je ferme le vendredi ».', reminder: 'Aucun rappel pour l’instant. Dites par exemple : « rappelle-moi de payer le loyer demain ».', goal: 'Aucun objectif pour l’instant. Dites par exemple : « mon objectif de janvier : 90 000 dh ».' } }) }),
  en: (u) => ({ memory: tell({ list: u.list, notes: many(u, 'note'), reminders: many(u, 'reminder'), goals: many(u, 'goal'), tax: 'your tax answers', pay: 'some payslip details',
    all: (l) => `Here is everything I remember about your business: ${l}.`, some: (x) => `You have ${x}.`, bin: 'Tap the bin to erase.', one: 'Here is what I had noted about that. Tap the bin and it is forgotten.', many: (n) => `I have **${u.n(n)} things** noted about that. Tap the bin next to the one to forget.`, none: 'I have nothing noted about that.',
    no: { note: 'I have not noted anything yet. Say for example: “remember that I close on Fridays”.', reminder: 'No reminder yet. Say for example: “remind me to pay the rent tomorrow”.', goal: 'No goal yet. Say for example: “my goal for January is 90,000 dh”.' } }) }),
  ar: (u) => ({ memory: tell({ list: u.list, notes: arab(u, 'ملاحظة واحدة', 'ملاحظتان', 'ملاحظات', 'ملاحظة'), reminders: arab(u, 'تذكير واحد', 'تذكيران', 'تذكيرات', 'تذكيرا'), goals: arab(u, 'هدف واحد', 'هدفان', 'أهداف', 'هدفا'), tax: 'أجوبتك عن الضرائب', pay: 'تفاصيل لبيانات الأجور',
    all: (l) => `هذا كل ما أتذكره عن محلك: ${l}.`, some: (x) => `لديك ${x}.`, bin: 'المس سلة المهملات للمحو.', one: 'هذا ما سجلته عن ذلك. المس سلة المهملات فأنساه.', many: (n) => `سجلت **${four(n, 'شيئا', 'شيئين', `${u.n(n)} أشياء`, `${u.n(n)} شيئا`)}** عن ذلك. المس السلة بجانب ما تريد نسيانه.`, none: 'لم أسجل شيئا عن ذلك.',
    no: { note: 'لم أسجل شيئا بعد. قل مثلا: « تذكر أنني أغلق يوم الجمعة ».', reminder: 'لا يوجد أي تذكير الآن. قل مثلا: « ذكرني بدفع الكراء غدا ».', goal: 'لا يوجد أي هدف الآن. قل مثلا: « هدفي في يناير 90000 درهم ».' } }) }),
  dj: (u) => ({ memory: tell({ list: u.list, notes: arab(u, 'نوطة وحدة', 'جوج نوطات', 'نوطات', 'نوطة'), reminders: arab(u, 'تذكير واحد', 'جوج تذكيرات', 'تذكيرات', 'تذكير'), goals: arab(u, 'هدف واحد', 'جوج أهداف', 'أهداف', 'هدف'), tax: 'الأجوبة ديالك على الضرائب', pay: 'شي تفاصيل ديال ورقة الخلاص',
    all: (l) => `هادشي كلو اللي عاقل عليه على الحانوت ديالك: ${l}.`, some: (x) => `عندك ${x}.`, bin: 'ورك على السلة باش تمسح.', one: 'ها شنو كنت قيدت على هادشي. ورك على السلة وغادي ننساه.', many: (n) => `عندي **${four(n, 'حاجة', 'جوج حوايج', `${u.n(n)} حوايج`, `${u.n(n)} حاجة`)}** مقيدين على هادشي. ورك على السلة حدا اللي بغيتي ننسا.`, none: 'ما قيدت والو على هادشي.',
    no: { note: 'مازال ما قيدت والو. قول مثلا: « عقل بلي كنسد نهار الجمعة ».', reminder: 'ما كاين حتى تذكير دابا. قول مثلا: « فكرني نخلص الكرا غدا ».', goal: 'ما كاين حتى هدف دابا. قول مثلا: « الهدف ديالي ف يناير 90000 درهم ».' } }) }),
  az: (u) => ({ memory: tell({ list: u.list, notes: many(u, 'note'), reminders: many(u, 'rappel'), goals: many(u, 'objectif'), tax: 'l’ajwiba dyalek 3la les impôts', pay: 'chi tafasil dyal les fiches de paie',
    all: (l) => `Hadchi kollo li 3a9el 3lih 3la l7anout dyalek: ${l}.`, some: (x) => `3endek ${x}.`, bin: 'Werrek 3la la corbeille bach tmse7.', one: 'Ha chno kent 9eyedt 3la hadchi. Werrek 3la la corbeille w ghadi nensah.', many: (n) => `3endi **${u.n(n)} 7wayej** m9eydin 3la hadchi. Werrek 3la la corbeille 7da li bghiti nensa.`, none: 'Ma 9eyedt walou 3la hadchi.',
    no: { note: 'Mazal ma 9eyedt walou. Goul matalan: « 3qel belli kansed nhar jem3a ».', reminder: 'Ma kayn 7ta rappel daba. Goul matalan: « fekkerni nkhelles lkra ghedda ».', goal: 'Ma kayn 7ta objectif daba. Goul matalan: « l’objectif dyali f janvier 90 000 dh ».' } }) }),
};
