/* Les pages de fond du site (21 déc. 2026) : les tarifs, « logiciel de caisse
 * au Maroc », la facture électronique, les outils gratuits et un guide par métier. Une page par
 * question que les commerçants posent à Google ou à un assistant.
 *
 * `claims` : le nombre minimum de phrases prouvées sur la page
 * (tools/site-pages-test.mjs). Un outil parle de lui, pas de Kiwi : zéro. */
export const TOPICS_PUBLISHED = '2026-12-21T22:00:00+00:00';
export const TOPICS = Object.freeze([
  { id: 'pricing', plan: 'basic', claims: 6, routes: { fr: '/fr/tarifs/', en: '/en/pricing/', ar: '/ar/الأسعار/' } },
  { id: 'morocco', plan: 'basic', claims: 15, routes: { fr: '/fr/logiciel-de-caisse-maroc/', en: '/en/pos-software-morocco/', ar: '/ar/برنامج-كاشير-المغرب/' } },
  { id: 'einvoicing', plan: 'basic', claims: 4, routes: { fr: '/fr/facturation-electronique-maroc/', en: '/en/e-invoicing-morocco/', ar: '/ar/الفاتورة-الإلكترونية-المغرب/' } },
  { id: 'tools', plan: 'basic', claims: 0, routes: { fr: '/fr/outils/', en: '/en/tools/', ar: '/ar/أدوات/' } },
  { id: 'cost', plan: 'basic', claims: 0, tool: 'cost', parent: 'tools', routes: { fr: '/fr/outils/cout-caisse-2-ans/', en: '/en/tools/pos-cost-calculator/', ar: '/ar/أدوات/تكلفة-الكاشير/' } },
  { id: 'ice', plan: 'basic', claims: 0, tool: 'ice', parent: 'tools', routes: { fr: '/fr/outils/verifier-ice/', en: '/en/tools/ice-checker/', ar: '/ar/أدوات/التحقق-من-ice/' } },
  { id: 'vat', plan: 'basic', claims: 0, tool: 'vat', parent: 'tools', routes: { fr: '/fr/outils/calcul-tva/', en: '/en/tools/vat-calculator/', ar: '/ar/أدوات/حساب-الضريبة/' } },
  { id: 'book', plan: 'basic', claims: 0, tool: 'book', parent: 'tools', routes: { fr: '/fr/outils/carnet-de-credit/', en: '/en/tools/credit-book/', ar: '/ar/أدوات/كناش-الكريدي/' } },
  { id: 'gBoutique', plan: 'basic', claims: 0, guide: 'boutique', routes: { fr: '/fr/guides/stock-boutique-vetements-taille-couleur/', en: '/en/guides/clothing-boutique-stock-by-size/', ar: '/ar/guides/مخزون-متجر-الملابس-حسب-المقاس/' } },
  { id: 'gEpicerie', plan: 'basic', claims: 0, guide: 'epicerie', routes: { fr: '/fr/guides/calculer-marge-epicerie/', en: '/en/guides/grocery-store-margin/', ar: '/ar/guides/حساب-هامش-ربح-البقالة/' } },
  { id: 'gMaison', plan: 'basic', claims: 0, guide: 'maison', routes: { fr: '/fr/guides/fixer-prix-vente-magasin-decoration/', en: '/en/guides/home-decor-pricing/', ar: '/ar/guides/تحديد-ثمن-البيع-محل-الديكور/' } },
  { id: 'gHotel', plan: 'basic', claims: 0, guide: 'hotel', routes: { fr: '/fr/guides/taux-occupation-revpar-riad/', en: '/en/guides/riad-occupancy-revpar/', ar: '/ar/guides/نسبة-الملء-revpar-رياض/' } },
  { id: 'gPressing', plan: 'basic', claims: 0, guide: 'pressing', routes: { fr: '/fr/guides/prix-piece-pressing/', en: '/en/guides/dry-cleaning-price-per-item/', ar: '/ar/guides/ثمن-القطعة-المصبنة/' } },
]);
export const TOPIC = Object.freeze(Object.fromEntries(TOPICS.map((t) => [t.id, t])));
