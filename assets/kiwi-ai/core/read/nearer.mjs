/* Kiwi AI · la question lue au plus près de ses mots.
 *
 *   « mets la robe amira en rupture »           un nom que la carte n'a pas : on demande lequel, on ne touche pas à tout le rayon
 *   « quel plat on vend quasiment plus »        le moins vendu, pas le plus vendu
 *   « tajines vendus hier soir après 19 h »     après 19 h, pas « le soir ou après 19 h ? »
 *   « la plus grosse facture à payer »          une facture, pas la liste des fournisseurs
 *   « bénéfice estimé ce mois-ci »              le bénéfice à la fin du mois, pas les ventes à venir
 *   « l'abaya Nour par taille »                 chaque taille et ce qu'il en reste
 *
 * closer(c, go) rend une lecture, ou null. fit(r, c, strangers) reprend celle des autres règles et l'ajuste. */
import { motif as M, NUMBER } from './norm.mjs';
import { tokens } from './names.mjs';
import { clock } from './clock.mjs';
import { addMonth } from '../period.mjs';

/* presque plus, à peine : « on ne vend presque plus de salade » ; « presque plus de lait » reste une question de stock */
const HARDLY = M('(?:presque|quasi\\w*|pratiquement) (?:plus|pas|jamais|rien)|hardly|barely|scarcely', '(?:تقريبا |يكاد |بالكاد )(?:لا |ما )?'), SELLING = M('vend\\w*|part\\w*|sort\\w*|command\\w*|s ecoule\\w*|sell\\w*|sold|move\\w*|order\\w*|kaytba3\\w*|tba3\\w*', '(?:ك|ت)?(?:ي|ت)?تباع\\S*|يباع|تباع|نبيع|كنبيعو');
const BIGGEST = '(?:plus (?:grosse?s?|grande?s?|importante?s?|elevee?s?|forte?s?|lourde?s?)|biggest|largest|highest|heaviest|main|principale?s?|top|akbar|kbar|a3la)', BIGAR = '(?:اكبر|اعلي|اغلي|اهم)';
export const BILLW = '(?:factures?|bills?|invoices?|factur\\w*|fatoura\\w*|lfactura\\w*)', UNPAIDW = M('a payer|a regler|impayee?s?|restante?s?|en attente|due|unpaid|outstanding|to pay|owe\\w*|(?:pas|non) (?:encore )?(?:payee?s?|reglee?s?)|ma ?(?:zal ma ?)?t?khe?ll?e?se?t?\\w*|khass\\w* tkhelles|nkhelles\\w*', '(?:غير|لم|ما|باقي ما) ?(?:ال)?(?:مؤداه|موداه|مدفوعه|تدفع|تؤد|تود|تخلص|تخلصات)\\S*|مستحقه|للدفع|للاداء|خاصها تخلص|(?:يجب|علي) (?:دفعها|اداوها|اداؤها)|نخلصها');
const BIGBILL = M(`${BIGGEST} (?:\\w+ ){0,2}${BILLW}|${BILLW} (?:\\w+ ){0,3}(?:la |le )?${BIGGEST}`, `${BIGAR} (?:ال)?(?:فاتوره|فاكتوره|فاكتورا)|(?:ال)?(?:فاتوره|فاكتوره) (?:\\S+ ){0,2}(?:ال)?${BIGAR}`);
/* attendu, estimé : un bénéfice à venir */
const HOPED = M('estim\\w*|prevu\\w*|prevision\\w*|previsionnel\\w*|attendu\\w*|expected|projected|projection|forecast\\w*|predicted|(?:fin|end) (?:du|de|of|of the) (?:mois|month)|l?(?:mo?ta?wa?9+[ae]?3|mota9a3)\\w*', '(?:ال)?(?:متوقع|متوقعه|منتظر|منتظره|تقديري|تقديريه|توقعات|توقع)|(?:نهايه|اخر|آخر) (?:هاد |هذا )?(?:ال)?شهر'), GAIN = M('benefices?|profits?|resultat|gain|l?r[ab]?[be]?[ae]?7|earnings?|net income', '(?:ال)?(?:ربح|ارباح|الارباح|الربح)');
const FACED = M('vs|versus|contre|against|than|par rapport (?:a|au|aux)|compared to|9bal|mo9arana', 'مقابل|(?:ب)?(?:ال)?مقارنه');
const BIGCOST = M(`${BIGGEST} (?:\\w+ )?(?:postes?|categor\\w*|expenses?|costs?|depenses?|charges?|spending|masrouf|masarif)|(?:quels?|quelles?|which|what) (?:postes?|categor\\w*|types? de depenses?|kind of (?:cost|expense)) .{0,16}(?:coute\\w*|mange\\w*|pese\\w*|costs?|takes?|eats?) .{0,8}(?:plus|most)|(?:postes?|categorie|depenses?|charges?) (?:de \\w+ )?(?:la |le )?${BIGGEST}`, `${BIGAR} (?:\\S+ )?(?:مصروف|مصاريف|المصاريف|تكلفه|نفقه|شارج)`);
const KINDW = M('postes?|categor\\w*|types?|kinds?|areas?|nou3|naw3', '(?:ال)?(?:نوع|فيه|بند|صنف)'), FIXED = M('(?:charges?|couts?|costs?|frais|depenses?) fixes?|fixed (?:costs?|charges?|expenses?)', '(?:ال)?(?:مصاريف|شارج) (?:ال)?(?:ثابته|قاره)');
const PERSIZE = M('par tailles?|(?:by|per) sizes?|taille par taille|size by size', '(?:حسب|علي حساب) (?:ال)?(?:مقاس|مقاسات|قياس|قياسات)');
const EACHSIZE = M('par tailles?|(?:selon|suivant) (?:la |les )?tailles?|(?:chaque|toutes les|quelles?) tailles?|taille par taille|(?:by|per|each|every|which|what) sizes?|size by size|(?:b|3la 7sab|7sab|koll) (?:l)?(?:taille|9iyas|9yas|size)\\w*', '(?:حسب|علي حساب|كل|لكل|بكل|اي|شمن|بال|ب) ?(?:ال)?(?:مقاس|مقاسات|قياس|قياسات|طاي|طايات)');
/* « les tailles les plus vendues » : ce qui part, pas ce qui ne se vend plus */
const TOPSIZE = M('(?:tailles?|sizes?|taya\\w*|l?9iyas\\w*|pointures?) (?:\\w+ ){0,3}(?:(?:le |les |la )?(?:plus|moins) (?:vend\\w*|demand\\w*|achet\\w*|populaires?)|(?:most|best|least) (?:sold|selling|popular)|sells? (?:the )?(?:most|best|least)|(?:se |part\\w* |qui )?(?:vend\\w*|part\\w*) (?:le )?(?:plus|mieux|moins)|kayt?ba3\\w*|kaymchi\\w*)|(?:best|top|most|least) (?:selling|sold|popular) sizes?|(?:meilleure?s?|top) tailles?', '(?:ال)?(?:مقاس|مقاسات|قياس|قياسات|طاي|طايات) (?:\\S+ ){0,2}(?:(?:ال)?(?:اكثر|اكتر|كثر|اقل|قل) (?:مبيعا|طلبا|بيعا)|(?:كت|ت|كي|ي)تباع\\S*)|(?:اكثر|اكتر|اقل) (?:ال)?(?:مقاس|مقاسات|قياس|قياسات) (?:مبيعا|طلبا)');
const LEASTW = M('moins|least', 'اقل|قل');
const PIECES = M('quantit\\w*|en nombre|pieces?|unites?|units?|by (?:number|volume)|volume|(?:les |the |le )?(?:plus|moins|most|least) (?:demande\\w*|commande\\w*|ordered|popular)|tleb\\w*|kayttleb\\w*', 'طلبا|(?:ال)?كميه|عدد|(?:ال)?مطلوب\\S*|(?:ك)?يطلب\\S*');
const BYVALUE = M('(?:by|in|per|par|en) (?:sales|revenue|value|money|ventes?|chiffre\\w*|ca|valeur|argent|montant)', '(?:ب|حسب )(?:ال)?(?:قيمه|مبلغ|مداخيل)');
const MANY = /(?:^| )(?:les |the |top |a7san |ahsan |افضل |احسن |اقل |اكثر |اسوا |اضعف |اهم )?(\S+) (?=(?:meilleur|pire|best|worst|top|plus|moins|least|most|plats?|produits?|articles?|items?|dishes|products?|d (?:lplat|lproduit|sel3a)|(?:ال)?(?:اطباق|طبق|منتجات|منتوجات|اصناف|سلع|ماكلات|طواجن|د ال)))/g;

/* « hier soir après 19 h » : l'heure dite est dans le soir, elle le précise */
function narrower(a, b) { const m = (w) => { const x = /^(\d+)?-(\d+)?$/.exec(w || ''); return x ? [x[1] ? +x[1] : 0, x[2] ? +x[2] : 30] : null; }, A = m(a), B = m(b); if (!A || !B) return null; return A[0] <= B[0] && A[1] >= B[1] ? b : B[0] <= A[0] && B[1] >= A[1] ? a : null; }

export function closer(c, go) {
  const { has, say, P, s0, W } = c, s = ` ${s0} `.replace(/\s+/g, ' '), it = c.item(), cat = c.cat(), sup = c.supplier();
  /* ── la taille qui part ── */
  if (say(TOPSIZE) && !has('stock', 'client', 'why', 'order') && !c.size && W.shelves) return go('sales', { free: 1, by: 'size', order: has('worst') || say(LEASTW) ? 'worst' : 'best', period: P || 'this_month', ...(it && it.full ? { item: it.names[0] } : cat && cat.full ? { category: cat.names[0] } : {}) }, null, 0.9);
  /* ── le plus gros poste de dépense ── */
  if (say(BIGCOST) && !it && !sup && !c.person() && !has('sale', 'why', 'compare', 'client', 'lower', 'up') && !c.dh.length && !c.pc.length && c.ps.length < 2) { if (say(FIXED)) return go('profit', { free: 1, period: 'last_month' }, 'fixed', 0.9); return go('expenses', { free: 1, period: P || 'this_month' }, say(KINDW) ? 'top_kind' : 'biggest', 0.9); }
  /* ── ce qu'on ne vend presque plus ── */
  if (say(HARDLY) && say(SELLING) && !has('stock', 'client', 'why', 'order', 'team') && !c.person() && !(it && it.full)) return go('sales', { free: 1, period: P || 'this_month', by: 'item', order: 'worst', category: cat && cat.full ? cat.names[0] : undefined }, 'worst', 0.9);
  /* ── hier soir, après 19 h ── */
  if (c.hours && !has('compare', 'best', 'worst', 'which', 'opening', 'work', 'remind', 'set', 'team', 'client', 'why', 'expense', 'profit') && has('sale', 'units', 'howmuch', 'did') && !c.person()) {
    const a = clock(s0), b = /** @type {any} */ (a && a.hours && !(a.days || []).length && clock(a.rest)); if (b && b.hours && b.hours !== a.hours && !(b.days || []).length) { const h = narrower(a.hours, b.hours); if (h) return go('sales', { free: 1, period: P || 'today', hours: h, item: it ? it.names[0] && it.full ? it.names[0] : it.said.join(' ') : undefined, category: !it && cat ? cat.names[0] : undefined }, null, 0.9); }
  }
  /* ── la plus grosse facture à payer ── */
  if (say(BIGBILL) && say(UNPAIDW) && !sup && !has('client', 'sale') && !(P && !/^(?:this_|next_|today|tomorrow|rest_)/.test(P))) return go('owed', { free: 1, until: P && /^(?:next_|this_week|rest_)/.test(P) ? P : undefined }, 'biggest', 0.9);
  /* ── les ventes hors taxe ── */
  if (has('ht') && has('sale') && !has('ttc', 'expense', 'bill', 'goal', 'price', 'client', 'team', 'paid', 'compare', 'supplier') && !say(GAIN) && !it && !cat && !sup && !c.person() && !c.hours && !c.dh.length && !c.pc.length && c.ps.length < 2 && plainSales({ period: P || '' })) return go('profit', { free: 1, period: !P ? 'this_month' : /^20\d\d-\d\d$/.test(P) && P > W.today.slice(0, 7) ? addMonth(P, -12) : P }, 'before_vat', 0.9);   // « before VAT » n'annonce pas l'avenir
  /* ── le bénéfice de deux mois : l'écart, puis chacun ── */
  if (say(GAIN) && !c.flags.perDay && c.ps.length === 2 && c.ps[0] !== c.ps[1] && c.ps.every((x) => !/^(?:next|last_\d+_\w+days?$|all)/.test(x)) && (has('compare') || say(FACED)) && !it && !cat && !sup && !c.person() && !c.pc.length && !c.dh.length && !has('margin', 'goal', 'tax', 'price', 'sale', 'expense', 'why')) return { calls: c.ps.map((x) => ({ name: 'profit', args: { period: x } })), focus: null, both: true, whole: true, exact: true, conf: 0.9 };
  /* ── le bénéfice attendu ── */
  if (say(GAIN) && say(HOPED) && !it && !cat && !sup && !c.person() && !c.pc.length && !c.dh.length && !has('goal', 'tax', 'vat', 'price', 'compare')) {
    const now = W.today.slice(0, 7); if (!P || P === 'this_month' || P === 'rest_of_month' || P === now || P === 'today') return go('profit', { free: 1, period: 'this_month' }, 'month_end', 0.9);
    const month = /^20\d\d-\d\d$/.test(P); if (month && P > addMonth(now, 8) && !/20\d\d/.test(s)) return go('profit', { free: 1, period: addMonth(P, -12) }, null, 0.9);   // en décembre, « le bénéfice estimé de novembre » est celui qui vient de finir
    if (/^next_|^this_week$|^rest_of_week$/.test(P) || month && P > now) return go('forecast', { free: 1, period: P }, 'profit', 0.9);
  }
  return null;
}

const DISHES = /^(?:item|category)$/, DAYBYDAY = M('jour par jour|day by day|n?har b n?har|jour apres jour', 'يوم بيوم|نهار بنهار|يوما بيوم'), AHEADW = M('prevision\\w*|previsionnel\\w*|estim\\w*|forecast\\w*|projection|projected|expected', '(?:ال)?(?:متوقع|متوقعه|تقديري|تقديريه|توقعات|توقع)');
/* tout le chiffre d'une période : ni article, ni heure, ni classement */
export const plainSales = (a) => Object.keys(a || {}).every((x) => x === 'period') && !/^(?:today|yesterday)$/.test((a || {}).period || '');
const doubt = (r) => ({ ...r, sure: false, conf: Math.min(r.conf, 0.6) });
/* Les noms que la carte n'a pas, juste après le nom du rayon : « la robe amira ». */
function unheardName(c, odd) {
  const cat = c.cat(), it = c.item(), said = [...new Set([...((cat && cat.said) || []), ...((it && it.said) || [])])]; if (!said.length || !odd.length) return null; const w = tokens(c.s0);
  for (let i = 0; i < w.length - 1; i++) { if (!said.includes(w[i]) && !said.some((x) => x === w[i].replace(/^ال/, ''))) continue; const L = []; for (let j = i + 1; j < w.length && odd.includes(w[j]) && L.length < 3; j++) L.push(w[j]); if (L.length) return [w[i], ...L].join(' '); }
  return null;
}
export function fit(r, c, strangers) {
  if (r && r.focus === 'no_vat' && (r.calls || []).length > 1) return { ...r, focus: null };   // le mois d'avant, à côté : son bénéfice, pas la TVA
  if (!r || !c || !r.sure || r.reply || (r.calls || []).length !== 1) return r; const k = r.calls[0], a = k.args || {}, { say, has } = c, put = (x, focus) => ({ ...r, calls: [{ name: k.name, args: Object.fromEntries(Object.entries({ ...a, ...x }).filter(([, v]) => v != null)) }], ...(focus !== undefined ? { focus } : {}) });
  /* un geste sur la carte ne touche jamais tout un rayon parce qu'un nom n'a pas été reconnu */
  if (k.name === 'change' && /^(?:hide|show|promo|price|remove|cost)$/.test(a.kind || '') && (a.category || (a.items || []).length > 1)) { const name = unheardName(c, strangers(c)); if (name) return put({ category: undefined, items: [name] }); }
  /* le bénéfice de chaque jour, la TVA estimée du trimestre, la CNSS de trois mois : la recherche rend autre chose, l'IA le dit */
  if (k.name === 'profit' && r.focus === 'per_day' && DAYBYDAY.test(` ${c.s0} `)) return doubt(r);
  if (k.name === 'taxes' && (say(AHEADW) && a.what === 'vat' || a.what === 'cnss' && /quarter|_year|^\d{4}$/.test(a.period || ''))) return doubt(r);
  if (k.name === 'stock' && !a.size && !a.color && !r.focus && say(EACHSIZE)) return a.item ? put({}, 'sizes') : say(PERSIZE) ? doubt(r) : r;
  if (k.name === 'expenses' && a.supplier && !r.focus && say(BIGBILL)) return doubt(r);
  if (k.name === 'expenses' && !a.supplier && !a.about && !a.category && !a.except && a.over == null && a.under == null && !a.compare && say(BIGCOST) && (!r.focus || r.focus === 'biggest')) return has('up') ? doubt(r) : put({}, say(KINDW) ? 'top_kind' : 'biggest');
  /* « ventes HT de novembre » : le total sans TVA, jamais le TTC sans le dire */
  if (k.name === 'sales' && has('ht') && !has('ttc')) return plainSales(a) ? { ...r, calls: [{ name: 'profit', args: { period: a.period || 'this_month' } }], focus: 'before_vat' } : doubt(r);
  if (k.name === 'expenses' && r.focus === 'biggest' && has('up')) return doubt(r);
  if (k.name === 'sales' && DISHES.test(a.by || '') && a.order !== 'none') {
    const x = {}; if (say(PIECES) && !say(BYVALUE) && !has('margin', 'profit') && !a.item) { if (a.order === 'worst') x.order = 'least'; else if (!a.order || a.order === 'best') x.order = 'quantity'; }
    if (a.limit == null) for (const m of ` ${c.s0} `.matchAll(MANY)) { const v = /^\d{1,2}$/.test(m[1]) ? +m[1] : NUMBER[m[1]]; if (v >= 2 && v <= 15) { x.limit = v; break; } }
    if (Object.keys(x).length) return put(x);
  }
  return r;
}
