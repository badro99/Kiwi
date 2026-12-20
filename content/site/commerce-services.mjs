/* Les services de Kiwi Commerce, par famille : la ligne « Et aussi » de
 * l'accueil et le catalogue lu par les moteurs (JSON-LD, OfferCatalog). La page
 * elle-même les présente en six panneaux (tools/commerce-page.mjs).
 *
 * Décisions du propriétaire, 20 déc. 2026 :
 * - Kiwi Commerce n'est pas qu'un site : Branding, Content, SEO, GEO et Ads se
 *   vendent aussi. Les termes du métier restent ; seul l'arabe se traduit.
 * - Le pack de base couvre le Web design ; tout le reste est sur devis.
 * - Ce sont des services de l'équipe, pas des promesses du logiciel : aucun
 *   data-claim ici. */
export const FAMILIES = [
  { id: 'branding', quote: true, services: ['naming', 'direction', 'identity', 'tone'] },
  { id: 'web', quote: false, services: ['uxui', 'store', 'hosting', 'stock', 'cod'] },
  { id: 'content', quote: true, services: ['shoot', 'copy', 'video'] },
  { id: 'search', quote: true, services: ['seo', 'geo', 'maps'] },
  { id: 'ads', quote: true, services: ['meta', 'gads'] },
];

export default {
  fr: {
    eyebrow: 'Nos services',
    strip: ['Branding', 'Web design', 'Content', 'SEO', 'GEO', 'Ads'],
    homeLine: 'Et aussi :',
    families: {
      branding: ['Branding', 'L’image de votre commerce'],
      web: ['Web design', 'Votre site, relié à votre stock'],
      content: ['Content', 'Vos photos et vos textes'],
      search: ['Search', 'Être trouvé par vos clients'],
      ads: ['Ads', 'Vos publicités payantes'],
    },
    services: {
      naming: 'Naming', direction: 'Direction artistique', identity: 'Identité visuelle', tone: 'Tone of voice',
      uxui: 'UX/UI design', store: 'Site e-commerce', hosting: 'Hébergement', stock: 'Stock et commandes', cod: 'Livraison et COD',
      shoot: 'Shooting produit', copy: 'Copywriting', video: 'Vidéo',
      seo: 'SEO', geo: 'GEO', maps: 'Google Maps',
      meta: 'Meta Ads', gads: 'Google Ads',
    },
  },
  en: {
    eyebrow: 'Our services',
    strip: ['Branding', 'Web design', 'Content', 'SEO', 'GEO', 'Ads'],
    homeLine: 'We also do:',
    families: {
      branding: ['Branding', 'What your business looks like'],
      web: ['Web design', 'Your website, linked to your stock'],
      content: ['Content', 'Your photos and your words'],
      search: ['Search', 'Being found by your customers'],
      ads: ['Ads', 'Your paid advertising'],
    },
    services: {
      naming: 'Naming', direction: 'Art direction', identity: 'Visual identity', tone: 'Tone of voice',
      uxui: 'UX/UI design', store: 'Ecommerce website', hosting: 'Hosting', stock: 'Stock and orders', cod: 'Delivery and COD',
      shoot: 'Product photography', copy: 'Copywriting', video: 'Video',
      seo: 'SEO', geo: 'GEO', maps: 'Google Maps',
      meta: 'Meta Ads', gads: 'Google Ads',
    },
  },
  ar: {
    eyebrow: 'خدماتنا',
    strip: ['الهوية التجارية', 'تصميم المواقع', 'المحتوى', 'SEO', 'GEO', 'الإعلانات'],
    homeLine: 'ونقوم أيضا بـ:',
    families: {
      branding: ['الهوية التجارية', 'صورة محلك عند الزبناء'],
      web: ['تصميم المواقع', 'موقعك، مربوط بمخزونك'],
      content: ['المحتوى', 'صورك ونصوصك'],
      search: ['الظهور في البحث', 'أن يجدك زبناؤك'],
      ads: ['الإعلانات', 'إعلاناتك المدفوعة'],
    },
    services: {
      naming: 'اختيار الاسم', direction: 'الإدارة الفنية', identity: 'الهوية البصرية', tone: 'أسلوب الخطاب',
      uxui: 'تصميم الواجهات', store: 'متجر إلكتروني', hosting: 'الاستضافة', stock: 'المخزون والطلبات', cod: 'التوصيل والدفع عند الاستلام',
      shoot: 'تصوير المنتجات', copy: 'كتابة النصوص', video: 'الفيديو',
      seo: 'الظهور في Google (SEO)', geo: 'الظهور في أجوبة الذكاء الاصطناعي (GEO)', maps: 'خرائط Google',
      meta: 'إعلانات فيسبوك وإنستغرام', gads: 'إعلانات Google',
    },
  },
};
