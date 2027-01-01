/* Supermarché · où un article est rangé, et qui le livre.
 *
 * Propriétaire, 30 décembre 2026 : « j'ai les boissons, je veux dedans l'eau, le
 * cola… où sont les sous-catégories ? » et « où est le fournisseur sur la fiche,
 * au tableau de bord et à la caisse ? ». Le catalogue savait déjà garder les
 * deux (`parentId` d'un rayon, `supplierId` d'un article) ; aucun écran du
 * supermarché ne les demandait ni ne les montrait.
 *
 * Un seul endroit pour les deux surfaces : l'arbre des rayons, la liste des
 * fournisseurs, les trois champs de la fiche (rayon, sous-catégorie,
 * fournisseur), et ce que la fiche affiche. Un seul niveau de sous-catégorie.
 * Les fournisseurs sont ceux du document d'achats (KiwiProcurement), les mêmes
 * que la page Fournisseurs. Aucune autre activité ne charge ces champs.
 * Test : tools/supermarket-shelf-test.mjs et supermarket-shelf-browser-test.mjs. */
import { orElse } from './market-icon-lost.js?v=2';

const W = {
  fr: { aisle: 'Rayon', sub: 'Sous-catégorie', sup: 'Fournisseur', none: 'Sans rayon', noSub: 'Aucune', noSup: 'Aucun pour le moment', unset: 'Non renseigné', pick: 'Choisir', usual: 'Souvent utilisés',
    keep: 'Ne pas changer', newAisle: 'Nouveau rayon…', newSub: 'Nouvelle sous-catégorie…', newSup: 'Nouveau fournisseur…', aislePh: 'Nom du rayon', subPh: 'Nom de la sous-catégorie', supPh: 'Nom du fournisseur', all: 'Tout' },
  en: { aisle: 'Aisle', sub: 'Subcategory', sup: 'Supplier', none: 'No aisle', noSub: 'None', noSup: 'None for now', unset: 'Not set', pick: 'Choose', usual: 'Often used',
    keep: 'Leave as is', newAisle: 'New aisle…', newSub: 'New subcategory…', newSup: 'New supplier…', aislePh: 'Aisle name', subPh: 'Subcategory name', supPh: 'Supplier name', all: 'All' },
  ar: { aisle: 'الرف', sub: 'الفئة الفرعية', sup: 'المورد', none: 'بدون رف', noSub: 'بدون', noSup: 'بدون في الوقت الحالي', unset: 'غير محدد', pick: 'اختر', usual: 'الأكثر استعمالا',
    keep: 'بدون تغيير', newAisle: 'رف جديد…', newSub: 'فئة فرعية جديدة…', newSup: 'مورد جديد…', aislePh: 'اسم الرف', subPh: 'اسم الفئة الفرعية', supPh: 'اسم المورد', all: 'الكل' },
};
export const shelfWords = (lang) => W[lang] || W.fr;
const li = (lang) => (lang === 'en' ? 1 : lang === 'ar' ? 2 : 0);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plain = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u0621-\u064a]+/g, ' ').trim();

/* Les rayons d'un petit supermarché, [français, anglais, arabe]. */
export const AISLES = {
  drinks: ['Boissons', 'Drinks', 'مشروبات'], dairy: ['Produits laitiers', 'Dairy', 'ألبان'], dry: ['Épicerie', 'Groceries', 'مواد غذائية'], canned: ['Conserves et sauces', 'Tins and sauces', 'معلبات وصلصات'],
  breakfast: ['Petit-déjeuner', 'Breakfast', 'فطور'], sweets: ['Biscuits et confiserie', 'Biscuits and sweets', 'بسكويت وحلويات'], bakery: ['Boulangerie', 'Bakery', 'مخبزة'], fresh: ['Fruits et légumes', 'Fruit and vegetables', 'خضر وفواكه'],
  frozen: ['Surgelés', 'Frozen', 'مجمدات'], hygiene: ['Hygiène', 'Personal care', 'نظافة شخصية'], cleaning: ['Entretien', 'Cleaning', 'تنظيف'], baby: ['Bébé', 'Baby', 'أطفال'],
};
/* D'autres noms du même rayon, écrits par un patron ou par un modèle Kiwi. */
const ALSO = { dairy: ['Crèmerie', 'Laitages'], dry: ['Épicerie salée', 'Alimentation'], canned: ['Conserves'], sweets: ['Confiserie', 'Biscuits', 'Snacks'], bakery: ['Pain'], hygiene: ['Hygiène et beauté', 'Hygiène & beauté'], cleaning: ['Produits ménagers', 'Ménage', 'Droguerie'] };
/* Ce qu'on range d'habitude dans chacun : proposé, jamais créé d'office. */
const SUBS = {
  drinks: [['Eau', 'Water', 'ماء'], ['Colas et sodas', 'Colas and sodas', 'كولا ومشروبات غازية'], ['Jus', 'Juices', 'عصائر'], ['Boissons énergisantes', 'Energy drinks', 'مشروبات الطاقة']],
  dairy: [['Lait', 'Milk', 'حليب'], ['Yaourts et desserts', 'Yoghurts and desserts', 'ياغورت وتحليات'], ['Fromages', 'Cheese', 'أجبان'], ['Beurre et margarine', 'Butter and margarine', 'زبدة ومارغرين'], ['Œufs', 'Eggs', 'بيض']],
  dry: [['Huiles', 'Oils', 'زيوت'], ['Sucre et farine', 'Sugar and flour', 'سكر ودقيق'], ['Pâtes, riz et couscous', 'Pasta, rice and couscous', 'معكرونة وأرز وكسكس'], ['Légumes secs', 'Pulses', 'قطاني'], ['Épices et sel', 'Spices and salt', 'توابل وملح'], ['Thé et café', 'Tea and coffee', 'شاي وقهوة']],
  canned: [['Thon et sardines', 'Tuna and sardines', 'طون وسردين'], ['Tomate et harissa', 'Tomato and harissa', 'طماطم وهريسة'], ['Mayonnaise et ketchup', 'Mayonnaise and ketchup', 'مايونيز وكيتشوب'], ['Olives et cornichons', 'Olives and pickles', 'زيتون ومخللات']],
  breakfast: [['Confiture et miel', 'Jam and honey', 'مربى وعسل'], ['Pâte à tartiner', 'Spreads', 'شوكولاتة للدهن'], ['Céréales', 'Cereals', 'حبوب الفطور'], ['Chocolat en poudre', 'Cocoa powder', 'مسحوق الكاكاو']],
  sweets: [['Biscuits', 'Biscuits', 'بسكويت'], ['Chocolats', 'Chocolate', 'شوكولاتة'], ['Chips et salés', 'Crisps and snacks', 'شيبس ومملحات'], ['Bonbons et chewing-gums', 'Sweets and gum', 'حلوى وعلكة']],
  bakery: [['Pain', 'Bread', 'خبز'], ['Viennoiseries', 'Pastries', 'معجنات'], ['Gâteaux', 'Cakes', 'حلويات']],
  fresh: [['Légumes', 'Vegetables', 'خضر'], ['Fruits', 'Fruit', 'فواكه'], ['Herbes', 'Herbs', 'أعشاب'], ['Fruits secs', 'Dried fruit and nuts', 'فواكه جافة']],
  frozen: [['Glaces', 'Ice cream', 'مثلجات'], ['Viandes et poissons', 'Meat and fish', 'لحوم وأسماك'], ['Légumes surgelés', 'Frozen vegetables', 'خضر مجمدة']],
  hygiene: [['Savon et gel douche', 'Soap and shower gel', 'صابون وجل الاستحمام'], ['Shampoing', 'Shampoo', 'شامبو'], ['Dentifrice', 'Toothpaste', 'معجون الأسنان'], ['Mouchoirs et papier', 'Tissues and paper', 'مناديل وورق']],
  cleaning: [['Lessive', 'Laundry', 'غسيل الملابس'], ['Vaisselle', 'Washing up', 'غسيل الأواني'], ['Sols et surfaces', 'Floors and surfaces', 'أرضيات وأسطح'], ['Javel', 'Bleach', 'جافيل'], ['Sacs poubelle', 'Bin bags', 'أكياس القمامة']],
  baby: [['Couches', 'Nappies', 'حفاضات'], ['Lait infantile', 'Baby milk', 'حليب الأطفال'], ['Lingettes', 'Wipes', 'مناديل مبللة']],
};
const aisleKey = (name) => { const n = plain(name); return Object.keys(AISLES).find((k) => AISLES[k].concat(ALSO[k] || []).some((x) => plain(x) === n)) || ''; };

/* ───────────── l'arbre des rayons ───────────── */
const byId = (cat, id) => (id ? cat.listCategories().find((c) => c.id === id) || null : null);
/* Une mère disparue ne cache pas sa fille : elle se lit au premier niveau. */
export function parentOf(cat, id) { const c = byId(cat, id); return c && c.parentId ? byId(cat, c.parentId) : null; }
export const tops = (cat) => { const all = cat.listCategories(), ids = new Set(all.map((c) => c.id)); return all.filter((c) => !c.parentId || !ids.has(c.parentId)); };
export const kids = (cat, id) => (id ? cat.listCategories().filter((c) => c.parentId === id) : []);
export const topId = (cat, id) => { const p = parentOf(cat, id); return p ? p.id : byId(cat, id) ? id : ''; };
/* « Boissons › Eau ». */
export function shelfPath(cat, id) { const c = byId(cat, id), p = parentOf(cat, id); return !c ? '' : p ? `${p.name} › ${c.name}` : c.name; }
/* Le rayon et ses sous-catégories : ce que montre « Boissons ». */
export const family = (cat, id) => new Set([id, ...kids(cat, id).map((c) => c.id)]);
/* Tous les rayons dans l'ordre de lecture, chaque sous-catégorie sous le sien. */
export const shelfList = (cat) => tops(cat).flatMap((c) => [{ id: c.id, name: c.name, path: c.name }, ...kids(cat, c.id).map((k) => ({ id: k.id, name: k.name, path: `${c.name} › ${k.name}`, parent: c.id }))]);
export const countOf = (cat, id) => [...family(cat, id)].reduce((n, x) => n + cat.categoryCount(x), 0);
export const usualSubs = (cat, id, lang) => { const c = byId(cat, id); return suggest(c ? aisleKey(c.name) : '', kids(cat, id), lang); };
function suggest(key, have, lang) { const got = new Set(have.map((c) => plain(c.name))); return (SUBS[key] || []).filter((n) => !n.some((x) => got.has(plain(x)))).map((n) => n[li(lang)]); }
export function ensureSub(cat, parentId, name) {
  const label = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40), top = byId(cat, parentId);
  if (!label || !top) return parentId || '';
  const has = kids(cat, parentId).find((c) => plain(c.name) === plain(label));
  if (has) return has.id;
  const made = cat.addCategory(label, top.color);
  if (made && cat.setCategoryParent(made.id, parentId)) return made.id;
  return made ? made.id : parentId;
}
export function ensureAisle(cat, name) {
  const label = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!label) return '';
  const has = tops(cat).find((c) => plain(c.name) === plain(label));
  return has ? has.id : cat.addCategory(label).id;
}

/* ───────────── les fournisseurs ───────────── */
const buys = () => { try { return window.KiwiProcurement || null; } catch (_) { return null; } };
export function supplierList() {
  try { return (buys().store.get().suppliers || []).filter((s) => s && s.id && s.name && s.active !== false && s.archived !== true).sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr')); } catch (_) { return []; }
}
export function supplierName(id) {
  if (!id) return '';
  try { const s = (buys().store.get().suppliers || []).find((x) => x && x.id === id); return s ? s.name : ''; } catch (_) { return ''; }
}
/* Le même nom tapé sur deux appareils donne le même identifiant : une fiche, pas deux (assets/stock/intake.js). */
function nameHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); }
export function ensureSupplier(name) {
  const label = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80), P = buys();
  if (!label || !P) return '';
  const has = supplierList().find((s) => plain(s.name) === plain(label));
  if (has) return has.id;
  const made = P.addSupplier({ id: 'sup-intake-' + nameHash(label.toLowerCase()), name: label });
  return made ? made.id : '';
}

/* Les articles d'un rayon (sous-catégories comprises) et d'une recherche, qui
   lit aussi le nom du rayon, de la sous-catégorie et du fournisseur. */
export function shelfProducts(cat, filter, q) {
  const words = plain(q), fam = filter && filter !== 'all' ? family(cat, filter) : null;
  let list = cat.listProducts({});
  if (fam) list = list.filter((p) => fam.has(p.categoryId));
  if (!words) return list;
  const hit = new Set(cat.listProducts({ q: String(q).trim() }).map((p) => p.id)), said = new Map();
  const about = (p) => { const k = p.categoryId + '\u0000' + (p.supplierId || ''); if (!said.has(k)) said.set(k, plain(shelfPath(cat, p.categoryId) + ' ' + supplierName(p.supplierId))); return said.get(k); };
  return list.filter((p) => hit.has(p.id) || about(p).includes(words));
}

/* ───────────── les champs de la fiche ───────────── */
/* Trois peaux : la fiche (tableau de bord, création en caisse), « Modifier » de la caisse, l'écran Réception. */
const UI = {
  pf: { wrap: (l, c, x) => `<label class="bqx-pf-f"${x}><span class="bqx-pf-l">${l}</span>${c}</label>`, cls: 'bqx-pf-in' },
  bqi: { wrap: (l, c, x) => `<label class="bqi-fg msf-lab"${x}><span class="msf-l">${l}</span>${c}</label>`, cls: '' },
  mks: { wrap: (l, c, x) => `<label class="mks-f"${x}><span>${l}</span>${c}</label>`, cls: '' },
};
const option = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
function subOptions(cat, aisle, sel, lang) {
  const w = shelfWords(lang), have = kids(cat, aisle), key = aisle && aisle[0] === '+' ? aisle.slice(1) : (byId(cat, aisle) ? aisleKey(byId(cat, aisle).name) : '');
  const more = suggest(key, have, lang);
  return option('', w.noSub, !sel) + have.map((c) => option(c.id, c.name, c.id === sel)).join('')
    + (more.length ? `<optgroup label="${esc(w.usual)}">${more.map((n) => option('+' + n, n, false)).join('')}</optgroup>` : '') + option('new', w.newSub, false);
}
/* o : { cat, lang, categoryId, supplierId, ui, attr: { aisle, newaisle }, only: 'aisle' | 'supplier', keep }
   keep : plusieurs articles à la fois, « Ne pas changer » d'abord. */
/* L'icône d'un article emballé, par son code-barres (market-icons.js), ou ''.
   La liste se charge une fois, au premier article sans photo ; onReady redessine. */
let icons = null, iconsAsked = false, onIcons = null;
export function ourIcon(p, onReady) {
  if (icons) return orElse(icons.iconOf(p), p);
  if (onReady && !onIcons) onIcons = onReady;   // la caisse demande la liste d'avance : l'écran qui l'attend se redessine, une fois
  if (!iconsAsked) { iconsAsked = true; import('./market-icons.js?v=11').then((m) => { icons = m; if (onIcons) onIcons(); }, () => { iconsAsked = false; }); }
  return '';
}

/* La photo devinée d'après le nom, quand le nom la mérite. « Pringles Paprika » n'est pas un tas de
   paprika, « ACE Citron » pas un citron, « Crème mains » pas un pot de crème. Tenu contre 6 332 noms
   vendus au Maroc (1er janvier 2027) ; au moindre doute, les initiales :
   TASTE : ce qui suit « au, goût, saveur, sans… » est un goût, pas l'article ;
   CARE : un cosmétique, un produit d'entretien ou un appareil n'a jamais la photo d'un aliment ;
   SWEET : un biscuit, un snack ou un bonbon non plus, sauf si l'article commence par le mot de la photo ;
   NEED : un mot à deux sens (crème, canette, pâte, « the » anglais) attend celui qui le confirme ;
   FRESH : un produit frais se nomme d'abord, après une marque c'est encore un goût.
   Le choix du patron (photoKey) passe toujours. */
const TASTE = / (au|aux|a la|a l|all|gouts?|saveurs?|aromes?|aromatisee?s?|parfum\S*|sans|avec|con|with|mit|sabor|flavou?r\S*|facon|بال\S*|بنكهة|بطعم) .*$/;
const starts = (w) => new RegExp('(^| )(' + w + ')');
const CARE = starts('shampo|apres sh|douche|gel |visage|corps|corporel|cheveux(?! d )|demelant|elseve|evoluderm|antisept|cologne|thermale|coiff|capillaire|peaux?( |$)|levres|yeux|cils|hydratan|nourrissan|reparat|anti ?rides|solaire|spf|bronz|epil|rasage|raser|rasoir|lotion|serum|masque|gommage|demaquill|dissolvant|toilette|nettoyant|deodorant|parfum|maquill|vernis|coloration|colorant|teinture|blond|karite|argile|nivea|garnier|l oreal|loreal|mixa|dove|mustela|lipikar|ordinary|dentifrice|bain de bouche|brosse|hygieni|intime|pour mains|couches?( |$)|lingettes|maternel|bebe|cerave|eucerin|vichy|soin|savon|nasal|essentielle|massage|شعر|'
  + 'lessive|adoucissant|assouplissant|detergent|degraissant|nettoy|lave |desodorisant|insecticide|bougie|lampe|aspirateur|machine|moulin|cafetiere|bouilloire|chauffe|appareil|electrique|grille (pain|viande)|grill viande|barbecue (a|en)|four( |$)|plancha|planche|service a|couteau|plateau|assiette|tasse|mug|verres a|bol( |$)|boite a|boite ovale|moules? (a|en) |poele|casserole|cocotte|egouttoir|rouleau a |bouteille a|isotherme|drap |housse|sac a dos|cartable|jouet|stylo|tondeuse|robot|blender|mixeur|casque|bluetooth|chats?( |$)|chiens?( |$)|croquettes|whiskas|friskies|litiere|biere|شامبو|صابون');
const SWEET = starts('balbitos|(my )?fak[iy]y?at?( |$)|cornet poulet|biscuit|biskuvi|gouters? |mikado|galettes?|magnum|petales|crousti|dinosaure|etoile|gache |cookie|oreo|cake|madeleine|madlin|gaufr|goufr|gauffr|petits? beurres?|palmiers?|sables?|brownie|muffin|donut|croissant|brioche|genoise|tarte|wraps?|wafer|barquillo|granola|muesli|cereal|cerelac|corn ?flakes|coco pops|special k|flocons|crunch|cracker|biscotte|sticks|crisp|chips|cheetos|doritos|pringles|lay s|lays|monster munch|leader|pop ?corn|cacahuete|cacahouete|peanut|snack|'
  + 'bonbon|candy|candies|confiser|sucette|chewing|gomme|pastille|nougat|turron|praline|truf|dragee|lingot|enrobage|barre|milka|lindt|bounty|kinder|mars |twix|snickers|praly|gelee|jelly|pudding|flan|flanc|mousse|glacee?s?( |$)|ice cream|iced|sorbet|dessert|danette|liegois|liegoies|liegeoi|energ|energy|proteine?|protein|whey|bcaa|capsule|nouilles|noodle|indomie|pizza|hot ?dog|sandwich|bouillon|knorr|cappuccino|amlou|raibi?|jamila|بسكو|بيسك');
const NEED = { creme: /fraiche|cuisine|cuisson|culinaire|liquide|entiere|epaisse|legere|uht|patissi|chantilly|fouett|لباخ|طبخ|طرية/, caramel: /^(sauce|sirop|nappage|coulis|topping|caramel liquide)/, sirop_vanille: /sirop|syrup/, lait_coco: /lait|milk|creme/, barbecue: /^sauce/, sweet_chili: /sauce/, cocktail: /sauce/, soja: /sauce/,
  concentre_tomate: /tomate|طماطم/, canette_cola: /^(?!.*(cola cao|coca car|haribo|mentos|gum|cake)).*(cola|coca|pepsi|soda|7 up|كوكا|بيبسي)/, papier_alu: /papier|feuille|rouleau/, spaghetti: /spag|sphag|lingu|pates( |$)|alimentaire|سباكيتي|معكرونة/, the_vert: /^(thes?|lot (de \d+ )?thes?|infusion) (?!original|protein|liquid|amber|jelly|cook)|(^| )tea|vert|noir|شاي|اتاي|أتاي/, tortillas: /^(?!.*(ch[iu]ps|nachos|pops|galette))/,
  liquide_vaisselle: /liquide|produit/, sac_kraft: /kraft|papier|courses|emporter/, huile: /^(?!.*(lavande|ricin|rose|nigelle|figue|fenugrec|sesame|coco|argan|extraordinaire|sublime|lavante|vitamine|morue|maquer|baby|thon |sardine))/, huile_olive: /^(?!.*(thon |sardine|maquer))/, sauce_pizza: /^(?!.*(thon |sardine|maquer))/,
  semoule: /^(?!.*(pain|lasagne|msemen|baghrir|couscous|biscuit))/, sucre: /^(?!.*(chocolat|fromage|ماسكرا))/, lait: /^(?!.*(tire lait|bledine|pain |كوكيز))/, miel: /^(?!.*pops)/, grenadine: /^(sirop|grenadine)/, mais: /^(?!.*(souffl|barbecue|kikos|pop))mais/, vermicelle: /^(?!.*(choco|cacao|sucre|multicol))/, noix: /^(?!.*coco)/, pain_rond: /^(?!.*(grill|toast))/, moutarde: /^(?!.*(rideau|drap))/, cheddar: /^(?!.*(nacho|rondelle))/,
  charbon: /^charbon|فحم|فاخر/, serviettes: /^serviettes?(?! (hyg|de bain|de plage|de toil|de mat|de nuit))/, pailles: /^pailles?/, gobelets: /^(gobelet|lot|\d+ gobelet)/, oeufs_plateau: /oeuf|بيض/, eau_pack: /^(?!.*(parfum|toilette|nasal|chauffe|micell|bouteille a ))/, cafe_moulu: /cafe|coffee|قهوة/, safran: /^safran|زعفران/, smen: /^smen|سمن/, pate_chocolat: /tartiner|pate|nutella/, beurre: /^(?!.*(arachide|cacahou|cacahuet|karite|السوداني))/ };
const FRESH = /^(legumes|fruits|herbes|viandes|poissons|epices)$/, FIRST = /^(amandes|noix|sel|sirop_chocolat|citron_confit)$/;
const LOOSE = /^(petite?s?|grosse?s?|botte|bouquet|filets?|viande|cuisses?|escalopes?|blancs?|steaks?|cotelettes?|cornets?|barquette|kg|kilo) /;
export function guessKey(K, p) {
  if (!p || p.photoKey || !K.family) return K.photoKey(p);
  const name = plain(String(p.name || '').replace(/œ/gi, 'oe')), head = name.replace(TASTE, ''), key = head ? K.match(/^pain (de )?semoule/.test(head) ? 'pain' : head) : '';   // un pain à la semoule est un pain
  if (!key) return '';
  const first = K.match(head.split(' ')[0]) === key, leads = first || !!K.match(head.split(' ')[0]);
  if (NEED[key] && !NEED[key].test(head)) return '';
  if (!/^(liquide_vaisselle|javel|eponge|papier_alu|butane|essuie_tout|sacs_poubelle|sardines)$/.test(key) && CARE.test(name)) return '';
  if (!first && !/^(beurre_cacahuete|pate_chocolat|pate_pizza|sauce_pizza)$/.test(key) && SWEET.test(head)) return '';
  if (FIRST.test(key)) return first || /^(gros sel|salt|fleur de sel|\S+ sel (fin|de))/.test(head) ? key : '';
  return leads || LOOSE.test(head) || !FRESH.test(K.family(key)) ? key : '';
}

export function placeHtml(o) {
  shelfCss();
  const { cat, lang } = o, w = shelfWords(lang), u = UI[o.ui] || UI.pf, at = o.attr || {}, top = topId(cat, o.categoryId), child = parentOf(cat, o.categoryId) ? o.categoryId : '';
  const c = u.cls ? ` class="${u.cls}"` : '';
  const have = new Set(cat.listCategories().map((x) => plain(x.name)));
  const more = Object.entries(AISLES).filter(([, n]) => !n.some((x) => have.has(plain(x))));
  const aisles = (o.keep ? option('keep', w.keep, true) : '') + option('', w.none, !top && !o.keep) + tops(cat).map((x) => option(x.id, x.name, x.id === top)).join('')
    + (more.length ? `<optgroup label="${esc(w.usual)}">${more.map(([k, n]) => option('+' + k, n[li(lang)], false)).join('')}</optgroup>` : '') + option('new', w.newAisle, false);
  const place = `${u.wrap(esc(w.aisle), `<select${c} data-msf-aisle ${at.aisle || ''}>${aisles}</select>`, '')}
    ${u.wrap(esc(w.aislePh), `<input${c} data-msf-newaisle ${at.newaisle || ''} maxlength="40" autocomplete="off">`, ' data-msf-box="aisle" hidden')}
    ${u.wrap(esc(w.sub), `<select${c} data-msf-sub>${subOptions(cat, top, child, lang)}</select>`, ` data-msf-box="sub"${top ? '' : ' hidden'}`)}
    ${u.wrap(esc(w.subPh), `<input${c} data-msf-newsub maxlength="40" autocomplete="off">`, ' data-msf-box="newsub" hidden')}`;
  return o.only === 'aisle' ? place : o.only === 'supplier' ? supplierHtml(o) : `<div class="${o.ui === 'bqi' || o.ui === 'mks' ? 'msf-2' : 'bqx-pf-grid msf-grid'}">${place}${supplierHtml(o)}</div>`;
}
function supplierHtml(o) {
  const w = shelfWords(o.lang), u = UI[o.ui] || UI.pf, c = u.cls ? ` class="${u.cls}"` : '', list = supplierList(), gone = o.supplierId && !list.some((s) => s.id === o.supplierId) ? supplierName(o.supplierId) : '';
  return `${u.wrap(esc(w.sup), `<select${c} data-msf-sup>${o.keep ? option('keep', w.keep, true) : ''}${option('', w.noSup, !o.supplierId && !o.keep)}${gone ? option(o.supplierId, gone, true) : ''}${list.map((s) => option(s.id, s.name, s.id === o.supplierId)).join('')}${o.noNew ? '' : option('new', w.newSup, false)}</select>`, '')}
    ${u.wrap(esc(w.supPh), `<input${c} data-msf-newsup maxlength="80" autocomplete="off">`, ' data-msf-box="newsup" hidden')}`;
}
export function wirePlace(root, o) {
  const q = (s) => root.querySelector(s), box = (k, on) => { const b = q(`[data-msf-box="${k}"]`); if (b) b.hidden = !on; };
  root.addEventListener('change', (e) => {
    const i = e.target; if (!i || !i.dataset) return;
    if ('msfAisle' in i.dataset) {
      const s = q('[data-msf-sub]'); box('aisle', i.value === 'new'); box('sub', !!i.value && i.value !== 'keep'); box('newsub', false);
      if (s) s.innerHTML = subOptions(o.cat, i.value === 'new' || i.value === 'keep' ? '' : i.value, '', o.lang);
      if (i.value === 'new' && document.activeElement === i) q('[data-msf-newaisle]').focus();
    } else if ('msfSub' in i.dataset) { box('newsub', i.value === 'new'); if (i.value === 'new' && document.activeElement === i) q('[data-msf-newsub]').focus(); }
    else if ('msfSup' in i.dataset) { box('newsup', i.value === 'new'); if (i.value === 'new' && document.activeElement === i) q('[data-msf-newsup]').focus(); }
  });
}
/* Ce que la fiche dit, rayon et fournisseur neufs créés au passage : à appeler
   quand le reste de la fiche est bon. Un champ absent ne se lit pas. */
export function readPlace(root, o) {
  const v = (s) => { const i = root.querySelector(s); return i ? String(i.value || '').trim() : ''; }, out = {}, cat = o.cat;
  if (root.querySelector('[data-msf-aisle]') && v('[data-msf-aisle]') !== 'keep') {
    const a = v('[data-msf-aisle]'), s = v('[data-msf-sub]');
    const top = a === 'new' ? ensureAisle(cat, v('[data-msf-newaisle]')) : a[0] === '+' ? ensureAisle(cat, AISLES[a.slice(1)][li(o.lang)]) : a;
    out.categoryId = (top && s ? (s === 'new' ? ensureSub(cat, top, v('[data-msf-newsub]')) : s[0] === '+' ? ensureSub(cat, top, s.slice(1)) : s) : top) || null;
  }
  if (root.querySelector('[data-msf-sup]') && v('[data-msf-sup]') !== 'keep') { const s = v('[data-msf-sup]'); out.supplierId = s === 'new' ? ensureSupplier(v('[data-msf-newsup]')) : s; }
  return out;
}

/* ───────────── ce que la fiche affiche ───────────── */
export function factsHtml(cat, p, lang, edit) {
  shelfCss();
  const w = shelfWords(lang), sup = supplierName(p.supplierId), ask = edit ? `<button type="button" class="msf-go" ${edit}>${esc(w.pick)}</button>` : '';
  const top = parentOf(cat, p.categoryId) || byId(cat, p.categoryId), sub = parentOf(cat, p.categoryId) ? byId(cat, p.categoryId) : null;
  const cell = (label, value) => `<div><dt>${esc(label)}</dt><dd${value ? '' : ' class="is-none"'}>${value ? esc(value) : esc(w.unset) + ask}</dd></div>`;
  return `<dl class="msf-facts" data-msf-facts>${cell(w.aisle, top && top.name)}${cell(w.sub, sub && sub.name)}${cell(w.sup, sup)}</dl>`;
}
/* Sous le nom, dans une liste : « Boissons › Eau · Sidi Ali Distribution ». */
export const shelfLine = (cat, p, lang) => [shelfPath(cat, p.categoryId) || shelfWords(lang).none, supplierName(p.supplierId)].filter(Boolean).join(' · ');
/* La deuxième rangée de pastilles, quand le rayon ouvert a des sous-catégories. `pill(id, label, n, on)`. */
export function subPills(cat, filter, lang, pill) {
  const top = topId(cat, filter), list = kids(cat, top);
  return list.length ? pill(top, shelfWords(lang).all, countOf(cat, top), filter === top) + list.map((c) => pill(c.id, c.name, cat.categoryCount(c.id), filter === c.id)).join('') : '';
}

/* ───────────── l'écran de vente ───────────── */
/* Le catalogue donne des rayons à plat (compat) : on y pose l'arbre. Une sous-catégorie porte `parent`, `up` et
   `short`, et ses articles `rayonUp`, pour qu'une promotion sur « Boissons » touche aussi « Eau ». */
export function shelfStock(cat, c) {
  const all = cat.listCategories();
  (c.RAYONS || []).forEach((r) => {
    const me = all.find((x) => x.id === r.id), up = me && me.parentId ? all.find((x) => x.id === me.parentId) : null;
    if (up) Object.assign(r, { parent: up.id, up: up.name, short: me.name, label: up.name + ' › ' + me.name });
  });
  const up = new Map((c.RAYONS || []).filter((r) => r.parent).map((r) => [r.id, r.parent]));
  Object.values(c.P || {}).forEach((p) => { if (p && up.has(p.rayon)) p.rayonUp = up.get(p.rayon); });
  return c;
}
const groups = (R) => { const out = new Map(); R.forEach((r) => { const id = r.parent || r.id; if (!out.has(id)) out.set(id, { id, label: r.parent ? r.up : r.label, own: null, subs: [] }); if (r.parent) out.get(id).subs.push(r); else out.get(id).own = r; }); return [...out.values()]; };
export const inShelfOrder = (R) => groups(R).flatMap((g) => (g.own ? [g.own] : []).concat(g.subs));
const tab = (e, id, label, n, on) => `<button class="bq-cat ${on ? 'on' : ''}" data-bq-cat="${e(id)}">${e(label)} <span class="bq-cat-ct">${n}</span></button>`;
const sum = (g) => (g.own ? g.own.items.length : 0) + g.subs.reduce((n, r) => n + r.items.length, 0);
export const shelfTabs = (R, open, e) => groups(R).map((g) => tab(e, g.id, g.label, sum(g), open === g.id || g.subs.some((r) => r.id === open))).join('');
/* La deuxième rangée, sous les rayons : les sous-catégories de celui qui est ouvert. */
export function shelfSubs(host, R, open, e, lang) {
  shelfCss();
  const g = groups(R).find((x) => x.subs.length && (x.id === open || x.subs.some((r) => r.id === open)));
  let row = host.nextElementSibling; row = row && row.id === 'bq-subs' ? row : null;
  if (!g) { if (row) row.remove(); return; }
  if (!row) { row = document.createElement('div'); row.id = 'bq-subs'; row.className = 'bq-cats bq-subs'; host.after(row); }
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', g.label);
  row.innerHTML = tab(e, g.id, shelfWords(lang).all, sum(g), open === g.id) + g.subs.map((r) => tab(e, r.id, r.short, r.items.length, open === r.id)).join('');
  row.onclick = host.onclick;
}

/* L'export : sous-catégorie et fournisseur en plus, quand le supermarché en a (son import relit les deux). */
export const shelfColumns = (cat) => (rows) => {
  const up = (c) => (c ? parentOf(cat, c.id) : null), sup = rows.map((r, i) => (i && r.sup ? supplierName(r.sup) : ''));
  if (rows.some((r, i) => i && up(r.cat))) rows.forEach((r, i) => { const m = i ? up(r.cat) : null; r.push(i ? (m ? r.cat.name : '') : 'sous_categorie'); if (m) r[1] = m.name; });
  if (sup.some(Boolean)) rows.forEach((r, i) => r.push(i ? sup[i] : 'fournisseur'));
};

export function shelfCss() {
  if (typeof document === 'undefined' || document.getElementById('msf-css')) return;
  const s = document.createElement('style'); s.id = 'msf-css';
  s.textContent = `
.msf-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; margin: 0; overflow: hidden; border: 1px solid var(--k-line, var(--n-200, #E2DED5)); border-radius: 14px; background: var(--k-line, var(--n-200, #E2DED5)); }
.msf-facts > div { min-width: 0; padding: 12px 14px; background: var(--k-surface-1, var(--surface, var(--paper, #F7F5F0))); }
.msf-facts dt { margin: 0 0 3px; font-size: 12.5px; font-weight: 500; color: var(--k-ink-2, var(--n-600, #56605B)); }
.msf-facts dd { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; margin: 0; font-size: 15px; font-weight: 600; overflow-wrap: anywhere; color: var(--k-ink-1, var(--ink, #0A0F0D)); }
.msf-facts dd.is-none { font-weight: 500; color: var(--k-ink-2, var(--n-600, #56605B)); }
.msf-go { min-height: 32px; padding: 0 4px; border: 0; background: none; color: var(--k-accent, var(--atlas, #0B6E4F)); font: 600 14px var(--sans, inherit); cursor: pointer; }
.msf-go:focus-visible { outline: 2px solid var(--atlas, #0B6E4F); outline-offset: 2px; border-radius: 6px; }
.msf-lab[hidden], .bqx-pf-f[hidden], .mks-f[hidden] { display: none !important; }
.bq-cats:has(+ .bq-subs) { padding-bottom: 6px !important; }
#pos-boutique .bq-cats.bq-subs { padding-top: 0; }
#pos-boutique .bq-cats.bq-subs .bq-cat:not(.on) { border-style: dashed; background-color: transparent; }
.bqx-pf.msf-dlg { display: block; }
.msf-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 560px) { .msf-facts { grid-template-columns: minmax(0, 1fr); } .msf-2 { grid-template-columns: minmax(0, 1fr); } }`;
  document.head.appendChild(s);
}
