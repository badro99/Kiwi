/* Kiwi AI · l'aide au comptoir que « imprimer » cachait : ressortir un ticket, sortir le rapport Z. L'imprimante, elle, reste à `printer`. */
import { motif as M } from './norm.mjs';

const PRINT = M('(?:re)?imprim\\w*|(?:re)?print\\w*|ressortir|ressors|sortir|sort|n?tba3\\w*|n?teb3\\w*|n?khe?rre?j\\w*|nimprimi\\w*', '(?:ن|ا|ت)?طبع\\S*|طباعه|اطبع|نخرج\\S*|نعاود\\S*');
const SLIP = M('tickets?|recus?|receipts?|bons?|additions?', '(?:ال)?(?:تيكي\\S*|تذكره|وصل|فاتوره|بون)');
const SECOND = M('(?:en |un |le |une )?(?:double|duplicat\\w*|copie|copy|deuxieme|second|autre|another|last|dernier|encore|again|a nouveau)|re(?:im)?print\\w*|reimprim\\w*|lost|perdu\\w*|ddi?ye3\\w*|di?ya3\\w*|tani|akhor|akhir|lekher', 'اخر|الاخير|ثاني|تاني|نسخه|ضاع\\S*|ضيع\\S*|تلف\\S*|عاود\\S*|مره اخري');
const ZREP = M('(?:le |the |rapport |report |ticket |du |l )?z(?: report| de caisse| du jour)?', '(?:ال)?(?:تقرير )?(?:ال)?(?:زيد|زاد|z)'), TUNE = M('imprimantes?|printers?|config\\w*|install\\w*|connect\\w*|marche pas|ne marche|not working|doesn t work|logo|entete|adresse', '(?:ال)?(?:طابعه|برانت\\S*)|ما ?كتطبعش|لا تعمل');

export function counterHelp(c) {
  const { say, has } = c; if (!say(PRINT) || say(TUNE) || has('expense', 'supplier', 'accountant', 'howmuch')) return null;
  if (say(SLIP) && say(SECOND)) return 'reprint';
  return say(ZREP) && !say(SLIP) ? 'z_report' : null;
}
