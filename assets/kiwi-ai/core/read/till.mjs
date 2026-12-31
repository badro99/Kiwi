/* Kiwi AI · « la caisse était juste hier ? », « il manquait combien dans la caisse ? », « qui a fermé la caisse ? ».
 * La première question du matin recevait les ventes d'hier. Un jour fini : le comptage. Aujourd'hui : ce qu'il devrait y avoir
 * (shop.mjs › drawer), sauf pour « qui a ouvert ». */
import { motif as M } from './norm.mjs';

const TILL = M('caisses?|tiroirs?|tills?|cash drawer|drawer|registers?|l?kess?a|l?caisse|sandou[9q]|sendou[9q]|s7ab lcaisse', '(?:ال|ل|ف|في)?(?:صندوق|كيسه|كيس|لاكيس|كاس)');
const RIGHT = M('justes?|exacte?s?|correcte?s?|equilibree?s?|ecarts?|il manqu\\w*|manquait|(?:de|en) (?:trop|moins)|erreurs?|right|correct|balanced?|short|over|missing|off|gap|difference|m9ad\\w*|m9ed\\w*|ma[dt]bou[td]\\w*|na9e?s\\w*|na9sa\\w*|n9es\\w*|zay[de]d?a?', 'مضبوط\\S*|مقاد\\S*|ناقص\\S*|نقص\\S*|خاص\\S*|فارق|الفارق|فرق|زايد\\S*|زائد\\S*|خصاص|صحيح\\S*');
const SHUT = M('(?:a ete |est |etait )?(?:bien )?(?:fermee?s?|cloturee?s?|comptee?s?)|(?:was|were|did|has been|is) .{0,20}(?:closed?|counted)|tsedd\\w*|tse?ddat|te7sb\\w*', 'تسد\\S*|سد|مسدود\\S*|اغلق\\S*|تحسب\\S*'), OPENED = M('(?:a|ont|qui) (?:ouvert|ferme|cloture|compte)|opened|closed|counted|(?:7ell|7al|sedd|7seb) l\\w+', 'حل|فتح|سد|اغلق|قفل|حسب');
const TROUBLE = M('bug\\w*|marche pas|fonctionne pas|bloqu\\w*|plant\\w*|works?|working|frozen|stuck|imprim\\w*|print\\w*|ticket|tickets|prix|price|code|pin|wifi|internet', 'خاسر\\S*|واقف\\S*|تيكي|ثمن');
/** @param {any} c @param {any} go */
export function tillRight(c, go) {
  const { say, has, P } = c; if (!say(TILL) || say(TROUBLE) || c.iff || has('how', 'client', 'supplier', 'stock', 'expense', 'salary', 'theft', 'set', 'add', 'debt', 'compare', 'profit') || c.item() || c.ahead) return null;
  const by = has('who') && say(OPENED), asked = say(RIGHT) || say(SHUT) || by; if (!asked || P && !/^(?:today|yesterday|\d{4}-\d{2}-\d{2})$/.test(P)) return null;
  const heard = ['close', 'mot:close', 'opening', 'mot:opening', 'open', 'mot:open', 'missing', 'mot:missing', 'loss', 'mot:loss', 'lost', 'mot:lost', 'low', 'howmuch', 'ecart', 'cash', 'mot:cash', 'who', 'mot:who', 'right', 'juste', 'kant', 'kan', 'm9adda', 'm9added', 'm9ad', 'مضبوط', 'مضبوطه', 'مقاد', 'مقاده'];
  if (P === 'today' && !by && !say(SHUT)) return go('shop_info', { free: 1, what: 'drawer' }, null, 0.9, { whole: true, exact: true, heard });
  return go('shop_info', { free: 1, what: 'drawer', day: P || 'last' }, by ? 'till_who' : null, 0.93, { whole: true, exact: true, heard });
}
