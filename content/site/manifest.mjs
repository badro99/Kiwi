/* kiwi-os.com · l'accueil et une page par métier. Généré par
 * tools/build-site.mjs, vérifié par tools/site-pages-test.mjs.
 *
 * Décembre 2026 (propriétaire, 5 déc.) : l'accueil parle de Kiwi en général,
 * pour tous les commerces ; chaque métier a sa page, avec son intention de
 * recherche (« logiciel caisse boutique Maroc »…), dans trois langues.
 * Allemand, italien, néerlandais et espagnol gardent l'accueil actuel.
 *
 * Les adresses suivent les guides et les fonctionnalités : barre finale,
 * mots de la langue, l'arabe en lettres arabes. */
export const SITE_LOCALES = Object.freeze(['fr', 'en', 'ar']);
/* Les accueils des autres langues (export de la landing actuelle). */
export const OTHER_HOMES = Object.freeze({ de: '/de/', es: '/es/', it: '/it/', nl: '/nl/' });
export const OTHER_NAMES = Object.freeze({ de: 'Deutsch', es: 'Español', it: 'Italiano', nl: 'Nederlands' });

export const SITE_PUBLISHED = '2026-12-05T22:00:00+00:00';
export const SITE_MODIFIED = '2026-12-20T16:00:00+00:00';

export const HOME = Object.freeze({
  id: 'home',
  routes: { fr: '/fr/', en: '/en/', ar: '/ar/' },
});

/* Le plan conseillé vient des paliers publiés (content/landing-pricing.json) :
 * la salle, la cuisine et l'équipe sont dans Pro ; tailles, couleurs, retours
 * et fiches clients dans Plus ; la caisse, le stock et le carnet dans Basic.
 * Hôtel et pressing n'ont pas de palier dédié dans la grille publique : la
 * page dit « dès Basic » et renvoie à la démo pour le conseil. */
export const TRADES = Object.freeze([
  { id: 'restaurant', icon: 'restaurant', plan: 'pro', routes: { fr: '/fr/caisse-restaurant/', en: '/en/restaurant-pos/', ar: '/ar/كاشير-المطعم/' } },
  { id: 'boutique', icon: 'checkroom', plan: 'plus', routes: { fr: '/fr/caisse-boutique/', en: '/en/boutique-pos/', ar: '/ar/كاشير-متجر-الملابس/' } },
  { id: 'epicerie', icon: 'local_grocery_store', plan: 'basic', routes: { fr: '/fr/caisse-epicerie/', en: '/en/grocery-pos/', ar: '/ar/كاشير-البقالة/' } },
  { id: 'maison', icon: 'chair', plan: 'plus', routes: { fr: '/fr/caisse-magasin-deco/', en: '/en/home-decor-store-pos/', ar: '/ar/كاشير-متجر-الديكور/' } },
  { id: 'hotel', icon: 'hotel', plan: 'any', routes: { fr: '/fr/logiciel-hotel/', en: '/en/hotel-software/', ar: '/ar/برنامج-الفندق/' } },
  { id: 'pressing', icon: 'local_laundry_service', plan: 'any', routes: { fr: '/fr/logiciel-pressing/', en: '/en/dry-cleaning-software/', ar: '/ar/برنامج-المصبنة/' } },
]);

/* Kiwi Commerce, le site de vente relié au stock Kiwi (propriétaire, 6 déc.
 * 2026 : à mettre en avant, « disponible » ; 14 déc. : forfait sans
 * abonnement, avec ou sans caisse). L'adresse reste celle de la « boutique en
 * ligne », déjà indexée. La page cite la caisse dès Basic pour qui a un magasin. */
export const COMMERCE = Object.freeze({
  id: 'commerce', icon: 'storefront', plan: 'any',
  routes: { fr: '/fr/boutique-en-ligne/', en: '/en/online-store/', ar: '/ar/متجر-إلكتروني/' },
});

export const PLAN_INDEX = Object.freeze({ basic: 0, plus: 1, pro: 2, ultra: 3, any: 0 });

/* Les pages qui existent déjà et que les pages métier citent. */
export const FEATURE_LINKS = Object.freeze({
  caisse: { fr: '/fr/fonctionnalites/caisse/', en: '/en/features/point-of-sale/', ar: '/ar/features/نظام-الكاشير/' },
  stock: { fr: '/fr/fonctionnalites/stock-catalogue/', en: '/en/features/inventory-catalog/', ar: '/ar/features/المخزون-والكتالوج/' },
  orderpro: { fr: '/fr/fonctionnalites/orderpro/', en: '/en/features/orderpro/', ar: '/ar/features/orderpro/' },
  hub: { fr: '/fr/fonctionnalites/', en: '/en/features/', ar: '/ar/features/' },
  guides: { fr: '/fr/guides/', en: '/en/guides/', ar: '/ar/guides/' },
});
