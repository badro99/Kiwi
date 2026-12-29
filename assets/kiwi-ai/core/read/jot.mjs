/* Kiwi AI · ce qui se note en trois mots, entre deux clients.
 *
 *   « 9yd 190 khodra lbar7 cash », « note 180 taxi »           une dépense, prête à confirmer
 *   « rja3 panini dajaj b 32 », « 250 بلاصة 290 »               un nouveau prix, et l'ancien prix dit n'est pas le nouveau
 *   « non mets 120 », « make it 11 actually », « pardon 590 »   la fiche d'avant, corrigée
 *
 * Rien n'est enregistré ici : la fiche s'affiche, et c'est le propriétaire qui confirme. */
import { motif as M, norm } from './norm.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';
import { spentOn } from '../spent-on.mjs';

const POLITE = '(?:(?:stp|svp|ok|oui|non|et|w|and|please|pls|hey|kiwi|عافاك|من فضلك) )*';
const NOTE = new RegExp(`^${POLITE}(?:note[rz]?|mets?|mettez|ajoute[rz]?|rajoute[rz]?|add|log|put|record|enter|register|enregistre[rz]?|inscri[stv]\\w*|saisi[srt]\\w*|9y+e?d\\w*|9iy+e?d\\w*|9e?yy?e?d\\w*|sejj?e?l\\w*|zi+d\\w*|قيد\\S*|سجل\\S*|احفظ\\S*|save|زيد\\S*|ضيف\\S*|اضف|اضيف\\S*|حط\\S*|دون|دخل) `);
const NOTMONEY = ['goal', 'loan', 'client', 'remind', 'margin', 'points', 'discount', 'promo', 'howmuch', 'why', 'who', 'salary', 'hour', 'work', 'cnss', 'stock'];
const ADVANCE = M('avances?|primes?|bonus|bonuses|tips?|pourboires?|tasbi9\\w*|lavance|remise|heures? supp\\w*|points?|gateau|tables?', '(?:ال)?(?:تسبيق\\S*|سلف\\S*|لافونس|لابريم|بريم\\S*|مكافاه|منحه|بوان\\S*)'), INCOME = M('ventes?|recettes?|sales?|encaiss\\w*|income|takings?|l?mbi3at|commandes?|orders?', '(?:ال)?مبيعات\\S*|بيعه|(?:ال)?مداخيل|طلبيه|كوموند'), PAIDW = M('pay[ee]\\w*|paid|regle\\w*|khl[ea]?s\\w*|cash|especes?|liquide|carte|card|virement|depenses?|expenses?|charges?|facture|bill|masr?o?u?f\\w*|frais|fournisseur\\w*|supplier', 'كاش|نقدا|خلصت\\S*|خلصنا\\S*|مخلص\\S*|مصروف|فاتوره|فاكتوره?|اداء|الفورنيسور|لفورنيسور|المورد|للمورد');
const GENERIC = /^(?:l |le |mon |the |my )?(?:fournisseu?rs?|suppliers?|(?:ال)?(?:فورنيسور|مورد))$/iu;
/* Un montant, un mot pour dire quoi, et aucune question. `sheet` prépare la fiche (intent.mjs). */
const SPENDW = / (?:depense|expense|masro?u?f|masrouf|مصروف|المصروف) \S{3}/, SPENDHEAD = /^.*?(?:d[ée]pense|expense|masr?ou?f|(?:ال)?مصروف)(?:\s+(?:de|du|d|for|dyal|ديال|د))?\s+/iu;
/* « add hichem note late again » : une note sur quelqu'un */
const NOTEON = /^\s*(?:please\s+)?(?:add|write|put|ajoute[rz]?|mets?|zid|زيد|اضف|أضف)\s+((?:\S+\s+){0,2}?)(?:a\s+|une\s+)?(?:notes?|ملاحظة)\s+(?!to |pour |for |au |sur )(\S.{3,})$/iu;
export function jotted(c, go, sheet) {
  { const m = NOTEON.exec(String(c.raw)), who = m && m[1].trim(); if (who && c.person() && !/\?/.test(c.s0)) return go('change', { free: 1, kind: 'note', text: `${c.person().names[0]} : ${m[2].trim()}` }, null, 0.9, { whole: true, exact: true }); }
  const { s0, has, say, dh, P } = c, s = s0.trim() + ' ', L = c.any.filter((v) => v >= 5 && !(v >= 2000 && v <= 2099 && c.any.length > 1)); if (!NOTE.test(s) || /\?/.test(s) || c.iff || has(...NOTMONEY) || say(ADVANCE) || say(INCOME) || c.pc.length || c.person() || c.client()) return null;
  /* « احفظ مصروف الجريدة » : une dépense, le montant se demande */
  if (SPENDW.test(s) && !dh.length && !L.length && !c.item()) { const x = sheet(c), text = label(String(c.raw).replace(SPENDHEAD, '').trim()); return text && text.length > 2 ? go('change', { free: 1, ...x, amount: undefined, text }, null, 0.9, { whole: true, exact: true }) : null; }
  if (P && !/^(?:today|yesterday|\d{4}-\d\d-\d\d)$/.test(P) || (dh.length || L.length) !== 1) return null; const it = c.item(), ing = c.ingredient(), money = dh.length || say(PAIDW);
  if ((it && it.full || ing && ing.full) && !say(PAIDW)) return null; const x = sheet(c); x.amount = x.amount ?? (dh[0] ?? L[0]); if (x.supplier && GENERIC.test(x.supplier)) delete x.supplier; if (!(x.amount > 0) || !(x.text || x.supplier)) return null;
  return money || P || spentOn(x.text || '') !== 'other' ? go('change', { free: 1, ...x }, null, 0.9, { whole: true, exact: true }) : null;
}
/* Ce que le libellé n'a pas à garder : « ليا », « khlestha », « j'ai oublié le ticket ». */
export const label = (t) => { if (!t) return t; const y = t.replace(/^(?:غير|ghir|gha|juste|just|only|seulement)\s+(?:(?:د|ديال|dyal|d|for|pour)\s+)?(?=\S{3})/iu, '').replace(/^(?:(?:كتب|اكتب|سجل|قيد|kteb|sejjel|note[rz]?|write)\s+)?(?:باللي|بلي|بأن|belli|bli|que|that)\s+(?=\S)/iu, '').replace(/^(?:put|log|add|note[rz]?|record|enter|mets?|ajoute[rz]?)\s+(?=\S+\s*\S)/iu, '').replace(/\s+(?:under|in|to|for|as|as an?|dans|en)$/iu, '').replace(/^(?:ليا|ليّا|لي|لينا|lia|liya|lina|moi|me)\s+/iu, '').replace(/\s*(?:khl[ea]?s[tn]?a?(?:ha|hom|h)?|khle?ssna(?:ha|hom)?|pay[ée]e?s?|r[ée]gl[ée]e?s?|paid|خلصتها|خلصناها|خلصتو|خلصت|خلصنا|مخلصة|مخلصه|مخلص|(?:mli|melli|mnin|when i|quand j|ملي|منين)\s.*|(?:j ?['’]?ai )?(?:oubli[ée]|perdu) (?:le |la |mon |ma )?(?:ticket|recu|reçu|facture)|mchit.*|مشيت.*)\s*$/iu, '').trim(); return y.length > 1 ? y : t; };

const SETP = new RegExp(`^${POLITE}(?:(?:je veux|j aimerais|peux tu|tu peux|i want to|can you|bghit|بغيت|اريد|ابغي) )?(?:passe[rz]?|baisse[rz]?|augmente[rz]?|monte[rz]?|remonte[rz]?|descend\\w*|mets?|mettez|mettre|change[rz]?|changing|modifie[rz]?|corrige[rz]?|set|bump|drop|lower|raise|make|put|move|update|rja3|rejj?e?3|redd?|bedd?e?l|bdel|dir|hbet|habbet|n9e?s|na99?e?s|tl?e?l?l?e?3|رد\\S*|رجع\\S*|بدل\\S*|غير\\S*|تغيير|تعديل|دير\\S*|نقص\\S*|زيد\\S*|طلع\\S*|هبط\\S*|عدل\\S*|خفض\\S*|ارفع|اجعل\\S*|خلي\\S*) `);
const WRONGPRICE = M('(?:trompe|erreur|mistake|wrong|ghlet\\w*|ghalt\\w*) .{0,20}(?:prix|price|taman|temen)', '(?:غلط\\S*|خطا) .{0,12}(?:ثمن|تمن|سعر)\\S*'), OLD = /(?:au lieu de|a la place de|instead of|rather than|plutot que|pas|not|contre|bla?ss?t|blassa(?:t)?|blaset|f ?blas(?:t|a)|3iwad|3wed|من|بدل|بدلا من|بلاصه|بلاصت|فبلاصه|عوض|كان) (\d+(?:\.\d+)?)(?: dh)?/g;
const NOPRICE = ['stock', 'order', 'howmuch', 'expense', 'client', 'team', 'goal', 'remind', 'bill', 'supplier', 'hour', 'why', 'who', 'when', 'points', 'sale', 'salary'];
export function repriced(c, go) {
  const { s0, has, P } = c, s = s0.trim() + ' '; if (!SETP.test(s) && !c.say(WRONGPRICE) || /\?/.test(s) || c.iff || c.pc.length || P && P !== 'today' || c.supplier() || has(...NOPRICE.filter((k) => k !== 'sale' || !has('promo', 'price')))) return null;
  const it = c.item(); if (!it || it.names.length !== 1 || c.person() || c.size) return null; const olds = [...s.matchAll(OLD)].map((m) => +m[1]), L = c.any.filter((v) => v >= 1 && !olds.includes(v)); if (L.length !== 1) return null;
  const n = L[0], led = new RegExp(` (?:a|to|l|b|at|for|ب|ل|لـ|الي|على|علي) ?${String(n).replace('.', '\\.')}(?!\\d)`).test(' ' + s), first = s.indexOf(` ${n}`), name = Math.min(...it.said.map((w) => s.indexOf(w)).filter((i) => i >= 0)); if (!led && !olds.length && !c.dh.length && !has('price') || first < name && !led) return null;
  return go('change', { free: 1, kind: 'price', items: [it.names[0]], new_price: n }, null, 0.9, { whole: true, exact: true });
}

/* Les mots d'une correction. Tout autre mot, et ce n'en est plus une. */
const AGAIN = new Set('non no nn pardon sorry oups oops desole attends wait plutot plutôt rather actually finalement en fait erreur trompe trompee me suis je j ai c est etait it is its was make set put change that le la les l mets met mettez mettre corrige passe redha reddha red redd dirha dirhom dir khelliha khelliha ghir la lla laa machi ma chi bdel beddel beddelha a to at pour for l b dh mad dhs h am pm only juste just seulement لا بل خليه خليها غير ديرها ديرو ردها ردو اجعله اجعلها بدلها بدلو صححها عفوا اسف سمحلي سمح اسمح اسمحلي سمحي ليا لي ليا ب ل الي على علي درهم الساعه ماشي وليس ليس pas not au lieu de instead of بدل بلاصه rappel montant amount prix price'.split(' '));
const HOURISH = /(?<![\d\p{L}])\d{1,2} ?(?:h(?:eures?)? ?(?:\d{2})?|:\d{2}|am|pm)?(?![\d\p{L}])/iu, HOURS = /(?<![\d\p{L}])(?:\d{1,2} ?(?:h(?:eures?)? ?(?:\d{2})?|:\d{2}|am|pm)|(?<=(?:à|a|at|m3a|مع|الساعة|ف) )\d{1,2})(?![\d\p{L}])/iu;
export function correction(c, prev) {
  const last = prev && (prev.calls || []).slice(-1)[0], a = last && last.args; if (!last || last.name !== 'change' || (prev.calls || []).length !== 1 || c.iff || /\?/.test(c.s0)) return null;
  const raw = c.raw.trim(), w = tokens(c.s0), rest = w.filter((x) => !AGAIN.has(x) && !/^\d+(?:h\d*)?$/.test(x) && !(FILLER.has(x) && x.length < 3)); if (rest.length || w.length > 10 || !/\d/.test(c.s0)) return null;
  if (a.kind === 'reminder') { const m = HOURISH.exec(raw), was = HOURS.exec(a.text || ''); if (!m || c.dh.length) return null; const unit = /[hap:]/i.test(m[0]) || !was ? '' : (/(am|pm|h)/i.exec(was[0]) || [''])[0], at = m[0].trim() + unit; return { name: 'change', args: { ...a, text: was ? a.text.replace(HOURS, at) : `${at} ${a.text}` } }; }
  const olds = [...` ${c.s0} `.matchAll(OLD)].map((m) => +m[1]), L = [...new Set([...c.dh, ...c.any])].filter((v) => v > 0 && !olds.includes(v)); if (L.length !== 1) return null;
  if (a.kind === 'price' && a.new_price != null) return { name: 'change', args: { ...a, new_price: L[0] } }; if (/^(?:expense|owe|pay|goal)$/.test(a.kind || '') && a.amount != null) return { name: 'change', args: { ...a, amount: L[0] } };
  return null;
}
/* « فالتمنية ونص على الكرا » : 8h30, comme on l'écrirait. */
const HW = { 'الوحده|وحده': 1, 'الجوج|جوج': 2, 'الثلاثه|التلاته|تلاته': 3, 'الربعه|ربعه|الاربعه': 4, 'الخمسه|خمسه': 5, 'السته|سته': 6, 'السبعه|سبعه': 7, 'التمنيه|تمنيه|الثمانيه': 8, 'التسعود|تسعود|التسعه': 9, 'العشره|عشره': 10, 'الحداش|حداش': 11, 'الطناش|طناش': 12 }, PAST = { ونص: 30, وربع: 15, 'وتلت': 20 };
export function clocked(t) {
  const w = String(t).split(' '), n = norm(w[0] || '').replace(/^(?:ف|ب|مع)(?=ال)|^(?:فل|بل|ف|ب)(?=[^ا])/, ''), k = Object.keys(HW).find((x) => x.split('|').includes(n)); if (!k || w.length < 2) return t;
  const m = PAST[norm(w[1])]; return `${HW[k]}h${m || ''} ${w.slice(m ? 2 : 1).join(' ')}`;
}
