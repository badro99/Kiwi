/* Kiwi AI · « Salma, affiche les ventes de ce matin » : on appelle Salma, on ne demande pas ses ventes à elle.
 *
 * Un prénom de l'équipe, une virgule, puis un ordre ou une question sur autre chose : le prénom s'enlève. Il reste quand
 * la suite parle de la personne : « Salma, combien d'heures ? », « Youssef, il a vendu combien ? ». */
import { norm, motif as M } from './norm.mjs';
import { findName, tokens } from './names.mjs';

const ORDER = M('affich\\w*|montr\\w*|donn\\w*|dis|dites|envoi\\w*|contact\\w*|appel\\w*|chang\\w*|modifi\\w*|mets|met|mettez|not\\w+|ajout\\w*|rajout\\w*|enlev\\w*|retir\\w*|supprim\\w*|cach\\w*|prepar\\w*|command\\w*|verifi\\w*|regard\\w*|imprim\\w*|export\\w*|show|give|tell|send|call|add|remove|hide|check|prepare|order|print|please|pls|put|set|get|make|update|look|note|can you|could you|peux tu|tu peux|pouvez vous|tu pourrais|chouf\\w*|chof\\w*|sift\\w*|sayft\\w*|sifet\\w*|zid\\w*|7eyy?e?d\\w*|7ayy?e?d\\w*|werr?i\\w*|wri\\w*|3ti\\w*|goul\\w*|dir\\w*|bghit\\w*|khass\\w*|3afak', 'شوف\\S*|شوفي\\S*|صيفط\\S*|صيفطي\\S*|زيد\\S*|زيدي\\S*|حيد\\S*|حيدي\\S*|وري\\S*|عطي\\S*|دير\\S*|ديري\\S*|بغيت\\S*|خاص\\S*|ارسل\\S*|ارسلي\\S*|اعرض\\S*|اظهر\\S*|اضف\\S*|اضيفي\\S*|احذف\\S*|غير\\S*|سجل\\S*|عافاك|من فضلك');
/* Ce qui parle d'elle ou de lui. */
const THEIRS = M('elle|il|lui|ses|son|sa|she|he|her|hers|his|him|they|their|dyalha|dyalo|liha|lih|3endha|3ando|hiya|howa|heures?|hours?|horaires?|shifts?|salaires?|salary|wages?|paie|paye|sa3at|swaye3|khlass?|absente?s?|retards?|late', 'هي|هو|ديالها|ديالو|ليها|ليه|عندها|عندو|لديها|لديه|ساعات\\S*|ساعاته\\S*|راتب\\S*|اجر\\S*|صالير\\S*|سوايع\\S*|غايب\\S*|غياب\\S*');
const DOES = M('a vendu|vend|vends|vendu|a fait|sold|sells?|did|works?|worked|travaill\\w*|bosse|ba3at?|dart?|khed\\w*|(?:ses|les) ventes', 'باع\\S*|دار\\S*|خدم\\S*|خدام\\S*|كتبيع|كيبيع|اشتغل\\S*');

export function uncall(raw, team) {
  const m = /^\s*([\p{L}'’-]{2,20})\s*[,،]\s*(\S[\s\S]*)$/u.exec(raw); if (!m || !team.length) return raw;
  if (!findName(` ${norm(m[1])} `, team, norm, { person: true, human: true })) return raw;
  const s = ` ${norm(m[2])} `, first = tokens(s).slice(0, 3).join(' ');
  if (THEIRS.test(s) || tokens(s).length < 2) return raw;
  return ORDER.test(` ${first} `) || !DOES.test(s) ? m[2] : raw;
}
