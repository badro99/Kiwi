/* Kiwi · plain words under the living sky.
 * The shop's own pages keep their trade words; the new look says the same thing the way an owner says it.
 * Only whole labels are changed, never a word inside a sentence and never a name someone typed. */
(function () {
  'use strict';
  const root = document.documentElement, W = {
    fr: { 'CA TTC': 'Ventes, TVA comprise', 'CA HT': 'Ventes hors TVA', 'du CA HT': 'des ventes hors TVA', 'Du CA HT': 'Des ventes hors TVA', 'Coût matière théorique': 'Coût matière selon vos recettes', 'Coût matière réel': 'Coût matière selon vos inventaires', 'sur le coût théorique': 'selon vos recettes', 'Sur le coût théorique': 'Selon vos recettes', 'Prime cost': 'Matière et personnel', 'Marge de contribution': 'Reste avant personnel et charges', Contribution: 'Reste', 'Contribution %': 'Reste, en %', 'Main d’oeuvre': 'Personnel', 'Marquer 86 sur menu': 'Masquer les plats', 'Marquer 86': 'Masquer les plats', 'Alertes 86': 'Épuisés', 'Aucune alerte 86.': 'Rien n’est épuisé.', '86 · indisponible': 'Épuisé', 'Opportunités ouvertes': 'Services à pourvoir', 'Taux succès': 'Paiements réussis', Ressource: 'Où' },
    en: { 'Theoretical food cost': 'Food cost by your recipes', 'Actual food cost': 'Food cost by your stock counts', 'Prime cost': 'Food and staff', 'Mark 86 on menu': 'Hide the dishes', 'Mark 86': 'Hide the dishes', '86 Alerts': 'Sold out', 'No 86 alerts.': 'Nothing is sold out.', '86 · unavailable': 'Sold out', 'Success rate': 'Payments completed', Resource: 'Where' },
    ar: { 'تكلفة المواد النظرية': 'تكلفة المواد حسب وصفاتكم', 'تكلفة المواد الفعلية': 'تكلفة المواد حسب الجرد', 'التكلفة الأساسية': 'المواد واليد العاملة', 'على التكلفة النظرية': 'حسب وصفاتكم', 'وضع علامة 86': 'إخفاء الأطباق', 'تنبيهات 86': 'الأصناف النافدة', 'لا توجد تنبيهات 86.': 'لا شيء نافد.', '86 · غير متاح': 'نافد', 'نسبة النجاح': 'المدفوعات الناجحة' }
  };
  const M = {}; Object.keys(W).forEach((l) => { M[l] = new Map(Object.entries(W[l])); });
  window.KiwiSkyWords = (t) => (M[root.lang] || M.fr).get(t) || t;
})();
