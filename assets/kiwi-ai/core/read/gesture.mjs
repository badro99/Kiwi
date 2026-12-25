/* Kiwi AI · un mot qui vaut un bouton. Tapé juste après une fiche à valider, « applique » l'applique et
 * « annule » la défait. La phrase entière doit le dire : « annule la commande d'hier » n'est pas un geste.
 * « ok » tout seul n'en est pas un non plus : un prix en caisse ne change pas sur un mot qui peut dire merci. */
import { norm, motif } from './norm.mjs';

const POLITE = motif('s il (?:te|vous) plait|svp|stp|please|pls|merci|thanks?|thank you|afak|3afak|kiwi|alors|donc|bon|bien|parfait|super|nickel|great|perfect|good|safi|yallah?|ok|okay|d accord|dakor|wakha|maintenant|now|daba|tout de suite|right away|tout|all|kolchi|c est bon|it s fine|just|juste|et|and|w|o', 'عافاك|من فضلك|شكرا|واخا|صافي|يالله|دابا|الان|كلشي|مزيان|تمام|و|حسنا|طيب');
const YES = motif('oui|ouais|yes|yep|yeah|ah|iyeh?|iyyeh?|ayeh|na3am|n3am', 'نعم|ايه|اييه|اه|ايوا|اجل');
const PRESS = motif('(?:do|apply|save|confirm|change|set|keep|put|send) (?:it|that|them|this|these|those|these prices|the prices|the price|this price)|(?:fais|faites|mets|mettez|applique[rsz]?|valide[rsz]?|confirme[rsz]?|enregistre[rsz]?|envoie|envoyez|change[rz]?|garde[rz]?|retiens)(?: (?:cela|ca|tout ca|ces prix|les prix|ce prix|le prix|moi ca|le|la|les))?(?: en caisse)?|apply|confirm|save|go ahead|go for it|do it|vas y|allez y|go|dirha|dirhom|dir ?ha|sjelha|sejjelha|sejjel|sir 3liha|te?bb?e?9(?:ha|hom|o)?|akked(?:ha)?', 'طبق|طبقها|طبقهم|طبقه|ديرها|ديرهم|ديرو|نفذ|نفذها|نفذه|سجل|سجلها|سجله|اكد|اكدها|سير عليها|احفظ|احفظها|احفظه|اعتمد|اعتمدها|اعتمده|غيرها|غيرهم');
const UNDO = motif('annule[rsz]?(?: (?:ca|le|la|les|tout|tout ca|ce changement))?|undo(?: (?:it|that|this))?|cancel (?:it|that|this)|revert(?: it| that)?|(?:remets|remettez|reviens|revenez|rends|remettre)(?: (?:le|la|les|ca|tout))?(?: (?:l ancien prix|les anciens prix|comme avant|en arriere))?|(?:l ancien prix|les anciens prix|comme avant|en arriere)|put (?:it|them|the old prices?|that) back|(?:go )?back|rej+e?3(?:ha|hom|o)?|rejje3 (?:kif kan|kima kan|taman l9dim)', 'تراجع|رجعها|رجعهم|رجعه|رجع|رجع (?:كيف كان|كيما كان|الثمن القديم)|الغ|الغها|الغاء|الغيها|ارجع|ارجعها|ارجعه|كما كان|كيف كان');

const plain = (t) => norm(t).replace(/[,.?]/g, ' ').replace(/\s+/g, ' ').trim();
const only = (s, ...res) => { let r = ` ${s} `, hit = false; for (const [re, counts] of res) { for (let i = 0; i < 4; i++) { const next = r.replace(re, ' '); if (next === r) break; r = next; if (counts) hit = true; } } return hit && !r.trim(); };
export function gesture(text) {
  const s = /\?|؟/.test(String(text)) ? '' : plain(String(text || '').slice(0, 120)); if (!s || s.split(' ').length > 9 || /\d{2,}|%/.test(s)) return null;
  if (only(s, [UNDO, true], [POLITE, false])) return 'undo'; return only(s, [PRESS, true], [YES, true], [POLITE, false]) ? 'press' : null;
}
/* « ok », « merci » : d'accord, mais rien n'est appliqué. */
export const nod = (text) => { const s = plain(String(text || '').slice(0, 80)); return !!s && s.split(' ').length <= 5 && only(s, [POLITE, true]); };
