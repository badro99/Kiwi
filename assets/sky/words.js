/* Kiwi · plain words under the living sky.
 * The shop's own pages keep their trade words; the new look says the same thing the way an owner says it.
 * The till's « Autre » is a transfer, and its own Z says so: every page says the same word.
 * Only whole labels are changed, never a word inside a sentence and never a name someone typed. */
(function () {
  'use strict';
  const root = document.documentElement, W = {
    fr: { 'Personnaliser ce plan': 'Utiliser ce plan', 'Kiwi Wallet': 'Virement', 'Kiwi Wallet QR': 'Virement', 'QR / Wallet': 'Virement', 'QR Wallet': 'Virement', 'Wallet': 'Virement', 'Portefeuille': 'Virement', 'CA TTC': 'Ventes, TVA comprise', 'CA HT': 'Ventes hors TVA', 'du CA HT': 'des ventes hors TVA', 'Du CA HT': 'Des ventes hors TVA', 'Coût matière théorique': 'Coût matière selon vos recettes', 'Coût matière réel': 'Coût matière selon vos inventaires', 'sur le coût théorique': 'selon vos recettes', 'Sur le coût théorique': 'Selon vos recettes', 'Prime cost': 'Matière et personnel', 'Marge de contribution': 'Reste avant personnel et charges', Contribution: 'Reste', 'Contribution %': 'Reste, en %', 'Main d’oeuvre': 'Personnel', 'Marquer 86 sur menu': 'Masquer les plats', 'Marquer 86': 'Masquer les plats', 'Alertes 86': 'Épuisés', 'Aucune alerte 86.': 'Rien n’est épuisé.', '86 · indisponible': 'Épuisé', 'Opportunités ouvertes': 'Services à pourvoir', 'Taux succès': 'Paiements réussis', Ressource: 'Où' },
    en: { 'Customise this plan': 'Use this plan', 'Kiwi Wallet': 'Bank transfer', 'Kiwi Wallet QR': 'Bank transfer', 'QR / Wallet': 'Bank transfer', 'QR Wallet': 'Bank transfer', 'Wallet': 'Bank transfer', 'Theoretical food cost': 'Food cost by your recipes', 'Actual food cost': 'Food cost by your stock counts', 'Prime cost': 'Food and staff', 'Mark 86 on menu': 'Hide the dishes', 'Mark 86': 'Hide the dishes', '86 Alerts': 'Sold out', 'No 86 alerts.': 'Nothing is sold out.', '86 · unavailable': 'Sold out', 'Success rate': 'Payments completed', Resource: 'Where' },
    ar: { 'خصّص هذا المخطط': 'استعمل هذا المخطط', 'Kiwi Wallet': 'تحويل بنكي', 'Kiwi Wallet QR': 'تحويل بنكي', 'QR / Wallet': 'تحويل بنكي', 'QR / محفظة': 'تحويل بنكي', 'محفظة': 'تحويل بنكي', 'المحفظة الإلكترونية': 'تحويل بنكي', 'تكلفة المواد النظرية': 'تكلفة المواد حسب وصفاتكم', 'تكلفة المواد الفعلية': 'تكلفة المواد حسب الجرد', 'التكلفة الأساسية': 'المواد واليد العاملة', 'على التكلفة النظرية': 'حسب وصفاتكم', 'وضع علامة 86': 'إخفاء الأطباق', 'تنبيهات 86': 'الأصناف النافدة', 'لا توجد تنبيهات 86.': 'لا شيء نافد.', '86 · غير متاح': 'نافد', 'نسبة النجاح': 'المدفوعات الناجحة' }
  };
  const M = {}; Object.keys(W).forEach((l) => { M[l] = new Map(Object.entries(W[l])); });
  /* the sample shop brings the names of its own goods in the three languages (sample-recipes.js, demo only) */
  window.KiwiSkyWords = Object.assign((t) => (M[root.lang] || M.fr).get(t) || t, { more: (o) => Object.keys(o).forEach((l) => Object.entries(o[l]).forEach(([k, v]) => M[l].set(k, v))) });
})();
