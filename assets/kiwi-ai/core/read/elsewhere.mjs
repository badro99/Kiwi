/* Kiwi AI · ce qui se fait sur une page de Kiwi, pas ici : enlever une dépense, corriger un stock, voir les tables ouvertes.
 * Ces phrases ressemblent à des ordres que Kiwi AI sait préparer (« retire 2 cafés » cache un café) : elles se lisent avant. */
import { motif as M } from './norm.mjs';

const ERASE = M('efface[rsz]?|supprime[rsz]?|enleve[rsz]?|retire[rsz]?|annule[rsz]?|delete|remove|erase|cancel|mse[7h]\\w*|7[ie]y+ed\\w*|7yed\\w*|7eyed\\w*', 'امسح|نمسح|احذف|نحذف|حيد|نحيد|الغ|الغي|حذف|مسح'), COST = M('depenses?|expenses?|(?:l)?masr?ou?f|(?:l)?masarif', '(?:ال)?مصروف|(?:ال)?مصاريف|(?:ال)?نفقه|(?:ال)?مصروفات');
const FIX = M('corrig\\w*|ajust\\w*|rectifi\\w*|recompt\\w*|modifi\\w*|chang\\w*|mets?|mettre|mettez|fix|correct\\w*|update|adjust\\w*|set|change|sa77e7|s7e7|beddel|nbeddel|retire[rsz]?|enleve[rsz]?|remove|7iyed|7eyed|ne9es', 'صحح|نصحح|تصحيح|عدل|تعديل|بدل|نبدل|غير|حيد|نحيد|نقص|انقص'), SHELF = M('stocks?|sstock|inventory', 'المخزون|مخزون|ستوك|الستوك|السطوك|سطوك');
const COUNT = M('(?:faire|fais|fait|faisons|lancer|commencer|demarrer|do|start|run|make|ndir|ndirou|n9ad) (?:l |le |un |une |the |a |my |mon )?(?:inventaire|inventory|stock ?take|stock ?count|comptage|jard)|stock ?take|stocktaking|nouvel inventaire|new count', '(?:ال)?جرد');
const LOST = M('(?:j ai|on a|nous avons|i|we) (?:jete|casse|gaspille|perdu|threw|thrown|broke|wasted|spilled)\\w*|threw away|rmi[tn]a?|lo7na|lo7t|therr?es\\w*|(?:sont|est) perimee?s?', 'رميت\\S*|لحنا|لحت|لاحو|رمينا\\S*|تهرس\\S*|انكسر\\S*|هرسنا|هرست');
const TABLES = M('(?:tables?|additions?|notes?|commandes?) (?:qui sont |sont |restent |encore |are |still )*(?:ouvertes?|occupees?|en cours|open|occupied|busy|7ellin|m7loulin|3amrin)|(?:open|occupied|busy|running) (?:tables?|bills?|checks?|tabs?|orders?)|tables? (?:libres?|free|vides?|empty|khawyin)|(?:free|empty) tables?|plan de (?:la )?salle|floor ?plan|table map', '(?:ال)?(?:طاولات|طبالي|طوابل|طاولة|طبله) (?:ال)?(?:مفتوحه|مشغوله|محجوزه|عامره|عامرين|خاويه|خاويين|فارغه|حره)|مخطط (?:ال)?قاعه|خطه (?:ال)?قاعه');

/* c : la phrase lue (intent.mjs › open). */
const INAPP = M('(?:in|on) (?:the |my )?(?:app|kiwi|dashboard)|dans (?:l )?(?:appli\\w*|kiwi|logiciel)|sur (?:l appli\\w*|kiwi)|f (?:l ?app\\w*|kiwi)', '(?:في|ف|فهاد) ?(?:ال)?(?:تطبيق|ابليكاسيون|لابليكاسيون)|فالتطبيق|فلابليكاسيون'), NOTEIT = M('record|enter|log|put|add|note|write|register|enregistr\\w*|not(?:e|er)|mett?\\w*|saisi\\w*|ajout\\w*|rentr\\w*|nsejj?el|n7ett?|nzid|ndekhe?l|nktb', 'نسجل|نقيد|نحط|ندخل|نزيد|اسجل|اضيف|ادخل|نكتب');
const SPENT = M('loan|repayments?|rent|ads?|marketing|bills?|invoices?|expenses?|credit|remboursement|loyer|pubs?|publicite|factures?|depenses?|charges?|kridi|lekra|lpub|fatoura', 'القرض|الكريدي|الكرا|الايجار|الاشهار|الاعلانات|مصروف|مصاريف|فاتوره|الفاتوره|فاكتوره');
export function elsewhere(c, go) {
  const { say, has, iff, any, W } = c; if (iff || has('why', 'who')) return null; const how = has('how', 'where');
  if (say(COST) && say(ERASE) && (how || !has('howmuch', 'which')) && !has('client', 'team', 'promo')) return go('how_to', { free: 1, topic: 'drop_expense' }, null, 0.9);
  /* « où, dans l'appli, je note le remboursement du crédit ? » : le chemin, pas le crédit */
  if (say(INAPP) && say(NOTEIT) && say(SPENT) && !has('howmuch', 'client', 'debt')) return go('how_to', { free: 1, topic: 'expense' }, null, 0.93);
  if (say(COUNT) && !has('howmuch', 'which', 'value') && !has('sale')) return go('how_to', { free: 1, topic: 'count_stock' }, null, 0.9);
  if (say(SHELF) && say(FIX) && !has('howmuch', 'which', 'order', 'price') && !(c.dh && c.dh.length) && (any.length || how || c.item() || say(M('corrig\\w*|ajust\\w*|rectifi\\w*|recompt\\w*|correct\\w*|adjust\\w*|sa77e7', 'صحح|نصحح|تصحيح')))) return go('how_to', { free: 1, topic: 'count_stock' }, null, 0.9);
  if (say(LOST) && (any.length || c.item()) && !(c.dh && c.dh.length) && !has('howmuch', 'client', 'sale', 'profit', 'team', 'points')) return go('how_to', { free: 1, topic: 'count_stock' }, null, 0.88);
  if (W.kitchen && say(TABLES) && !has('sale', 'avg', 'best', 'worst', 'client', 'supplier') && !(c.dh && c.dh.length)) return go('how_to', { free: 1, topic: 'tables' }, null, 0.9);
  return null;
}
