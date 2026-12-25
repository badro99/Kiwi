/* Kiwi AI · les mots écrits DANS les fichiers. [français, anglais, arabe] */
const W = {
  resume: ['Résumé', 'Summary', 'ملخص'], total: ['Total', 'Total', 'المجموع'], check: ['À vérifier', 'To check', 'للمراجعة'], good: ['Bon à savoir', 'Good to know', 'معلومات مفيدة'], fill: ['à compléter', 'to fill in', 'للإكمال'],
  made: ['Préparé avec Kiwi le {d}', 'Made with Kiwi on {d}', 'أعد بواسطة Kiwi يوم {d}'], page: ['Page {a} sur {b}', 'Page {a} of {b}', 'صفحة {a} من {b}'], inExcel: ['{n} lignes : la liste entière est dans le fichier Excel.', '{n} lines: the full list is in the Excel file.', '{n} سطرا: القائمة الكاملة في ملف Excel.'],
};
export const say = (lang) => { const i = lang === 'en' ? 1 : lang === 'ar' ? 2 : 0; return (k, v = {}) => W[k][i].replace(/\{(\w)\}/g, (_, x) => v[x]); };
