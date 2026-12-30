/* Kiwi AI · ce que la phrase demande et qu'aucune des recherches retenues ne porte.
 *
 * Mesuré avec la vraie IA le 29 déc. 2026 (145 questions neuves) : seule, une moitié de question répondue avec assurance trompe plus qu'un
 * « je regarde ». Ici, les mots qui changent la réponse et que l'IA laisse tomber sans le dire. Le grand modèle prend la question.
 *
 *   uncarried(calls, focuses, said)   vrai : la réponse serait à côté
 *   astray(parts, V, W)               l'IA a donné un nom que la boutique ne connaît pas : « je ne trouve pas » n'est pas encore une réponse */
import { motif as M } from './norm.mjs';

const CHANNEL = M('glovo|jumia|yassir|kaalix|insta(?:gram)?|(?:site|boutique) en ligne|online (?:shop|store|orders?)', 'غلوفو|جلوفو|كلوفو|جوميا|انستا\\S*|انستغرام|انستكرام');
const BYCHANNEL = new Set(['sales', 'cancellations', 'customers']);
const TOGETHER = M('plus|avec|with|together|ensemble|formules?|packs?|combos?|bundles?|m3a|les deux (?:a|pour)|both for', 'مع|بجوج|معا|زائد');
const PARTPAID = M('partiel\\w*|partial\\w*|acomptes?|deposits?|(?:la )?moitie|half|en plusieurs fois|installments?|tasbi9|3arboun', 'جزئ\\S*|تسبيق|عربون|نص|نصف|مقدم');
const ONELINE = M('(?:une |la |cette )?ligne|un (?:article|plat|produit)|one (?:line|item|dish)|a (?:line|dish)|(?:deja )?envoye\\w* (?:en|a la) cuisine|sent to (?:the )?kitchen|wa7ed (?:tbe9|plat|article)', '(?:واحد )?(?:السطر|سطر)|للكوزينه|للمطبخ|(?:ل|ف)الكوزينه');
const DELIVERS = M('livr\\w* (?:\\w+ ){0,3}(?:regulier\\w*|a l heure|en retard|a temps|le plus vite|vite)|deliver\\w* (?:\\w+ ){0,3}(?:regular\\w*|on time|late|fastest)|(?:regularite|ponctualite|retards?) (?:de |des )?livraisons?', '(?:يوصل|كيوصل|يسلم|توصيل)\\S* (?:\\S+ ){0,3}(?:فالوقت|في الوقت|بانتظام|معطل)');
const ONIT = M('fi(?:ha|h|hom)|dessus|(?:on|from) (?:it|that|them)', 'فيها|فيه|فيهم|منها|منه|عليها|عليه');
const PEREACH = M('(?:par|per|by|each|every|chaque) (?:staff|employees?|employes?|serveu\\w*|vendeu\\w*|personne|person|head|membres?|members?)|l ?koul (?:wa7ed|khddam)', 'لكل (?:موظف|واحد|خدام|شخص|عامل)');
const AVERAGE = M('moyenne?|average|avg|lmoyen\\w*', '(?:ال)?(?:متوسط|معدل)');
const NAMED = ['item', 'category', 'ingredient', 'items'];

export function uncarried(calls, focuses, said0) {
  const L = calls || [], said = ` ${String(said0 || '').trim()} `, any = (n) => L.some((c) => c.name === n), F = [].concat(focuses || []);
  if (!L.length) return false;
  /* « ch7al mn commande glovo t annulat » : les annulations de tout le monde, pas celles de Glovo. */
  if (CHANNEL.test(said) && L.some((c) => BYCHANNEL.has(c.name)) && !L.some((c) => c.args.channel || c.args.by === 'channel' || c.name === 'expenses' || c.name === 'message')) return true;
  for (const [i, c] of L.entries()) {
    const a = c.args || {};
    /* « couscous plus thé à 85 dh » : un prix pour les deux, pas 85 dh chacun. */
    if (c.name === 'change' && a.new_price != null && [].concat(a.items || []).length > 1 && TOGETHER.test(said)) return true;
    /* « enregistrer un paiement partiel », « annuler une ligne déjà en cuisine » : aucun de nos modes d'emploi n'en parle. */
    if (c.name === 'how_to' && (PARTPAID.test(said) && !/^(?:credit|debts?|clients)$/.test(a.topic || '') || /^(?:cancelled|refund)$/.test(a.topic || '') && ONELINE.test(said))) return true;
    if (/^supplier/.test(c.name) && DELIVERS.test(said)) return true;
    /* « la pièce la plus vendue, et le bénéfice dessus ? » : celui de cette pièce, pas celui de la boutique. */
    if (c.name === 'profit' && L.length > 1 && ONIT.test(said) && !NAMED.some((k) => a[k] != null) && L.some((x) => x !== c && x.name === 'sales' && (x.args.by === 'item' || x.args.item))) return true;
    /* « le chiffre moyen par employé » : un classement ne le dit pas. */
    if (c.name === 'sales' && a.by === 'seller' && (AVERAGE.test(said) && PEREACH.test(said) || F[i] === 'average')) return true;
  }
  return false;
}

const NOBODY = new Set(['item-unknown', 'category-unknown', 'supplier-unknown', 'client-unknown', 'person-unknown', 'ingredient-unknown']);
export function astray(parts, V, W = {}) {
  if (!V || V.by !== 'ai') return false; const own = [...(W.items || []), ...(W.cats || [])];
  return (parts || []).some((p) => { const ask = p.r && p.r.ask, a = p.args || {}; return NOBODY.has(ask) || ask === 'item-not-sold' && !own.includes(a.item || a.category) || ask === 'expense-unknown' && a.except != null; });
}
