/* Kiwi AI · « à qui je dois de l'argent ? », « j'ai réglé Distrib », « je dois 3 000 à Atlas Froid pour le 15 » : ce que la
 * boutique doit à ses fournisseurs, et ses chèques.
 *
 * Deux sens à ne jamais confondre : « qui me doit » (les clients) et « à qui je dois » (les fournisseurs). En darija,
 * « كيسالني » (il me réclame) est ce que JE dois ; « كنسال » (je réclame) est ce qu'ON me doit. */
import { motif as M, norm, lev } from './norm.mjs';
import { when } from './when.mjs';
import { FILLER, whole } from './words.mjs';
import { goodsWord, tokens } from './names.mjs';

/* « je dois payer » compte ; « je dois commander », « je dois vendre » non. */
const DO = '(?! (?!pay|regl|rembours|vers|sold|donn|encore|toujours)\\w+(?:er|ir|oir|dre|ttre|ire)\\b)';
const IOWE = M([
  `a qui (?:est ce qu(?:e|on)? ?)?(?:je |j |on |nous )?(?:dois|doit|devons|devrais)(?: (?:je|on|nous))?${DO}`,
  `(?:combien|cb|cbn|qu est ce que|(?<!est )ce que|c est quoi ce que) (?:est ce que )?(?:je|on|nous) (?:leur |lui )?(?:dois|doit|devons)(?: (?:encore|toujours))?${DO}`,
  `(?:combien|cb|que) (?:dois je|doit on|devons nous)(?: (?:encore|toujours))?${DO}`,
  '(?:je|on|nous) (?:leur |lui )?(?:dois|doit|devons) (?:encore |toujours )?(?:combien|quoi|de l argent|des sous|\\d[\\d.]*)',
  'mes (?:dettes?|creanciers?)|dettes? (?:fournisseurs?|envers|chez|aux?)|(?:solde|encours|comptes?|situation|releve|ardoise|credits?) (?:(?:de|du|des|d|chez|avec|aupres|mes|les|mon|le|l) )*fournisseurs?',
  '(?:qui|quels? fournisseurs?) (?:est ce que )?(?:je |on )?(?:dois|doit)(?: je| on)? (?:payer|regler)|(?:payer|regler) qui',
  '(?:do|did|that|still|which|what|whom?) (?:i|we) (?:still )?owe(?! me| us)|(?:i|we) (?:still )?owe(?! me| us)|(?:my|our) (?:debts?|creditors?|payables?)|accounts? payables?|supplier (?:debts?|balances?)|(?:who|which suppliers?) (?:do i|should i|must i|do we) (?:have to |need to )?pay',
  '(?:ka|kay|kat|kait|kai|tay|ta)?y?t?sal(?:ni|ouni|oni|uni|ouna|ona|iwni)|(?:l)?(?:kridi|credi|credit|dettes?|doyoun|flous) (?:li |lli |elli )?(?:3li?ya|3lia|3lina)|(?:ch7al|chhal|ch7el|chno|achno|chnou) (?:li |lli )?(?:ba9i )?(?:3li?ya|3lia|3lina)|(?:3li?ya|3lia|3lina) (?:chi |l |d )?(?:kridi|credi|credit|flous|dettes?)|chkoun (?:li |lli )?(?:khassni|khasni|khssni|khass) n?khe?ll?e?s\\w*',
].join('|'), [
  '(?:ك|ت|كا)?ي?ت?سال(?:ني|وني|ونا|يني)|(?:شحال|شنو|اشنو|شكون|اش) (?:اللي |لي )?(?:باقي )?(?:عليا|علينا)|(?:عليا|علينا) (?:شي )?(?:ال)?(?:كريدي|ديون|دين|فلوس|فاتورات|فواتير|فاكتورات)',
  '(?:كريدي|ديون|دين|فلوس|فاتورات|فواتير|فاكتورات) (?:اللي |لي |التي |الي )?(?:باقيين |باقيه |باقي )?(?:عليا|علينا|علي|في ذمتي|فذمتي)|شكون (?:اللي )?خاصني نخلص\\S*',
  'لمن (?:ادين|انا مدين|نحن مدين\\S*|علي)|كم ادين|(?:ادين|ندين) (?:ب|ل|لل|لاي|لمورد)\\S*|(?:انا|نحن) مدين\\S*|ديوني|ديون (?:ال)?(?:موردين|فورنيسور\\S*)|مستحقات (?:ال)?موردين|(?:من|اي مورد|لمن) (?:يجب|علي) (?:ان )?(?:ادفع|اسدد|اودي)\\S*',
].join('|'));
/* Des factures qu'on n'a pas encore payées. */
const UNPAID = M([
  'factures? (?:fournisseurs? )?(?:(?:que |qui )?(?:je |j |on |ne |n )*(?:ai |a |sont |est )?(?:pas|non|jamais) (?:encore )?(?:paye|regle)\\w*|impayees?|a (?:payer|regler)|en (?:retard|attente|souffrance)|restantes?|ouvertes?|dues?|echues?|qui (?:restent|tombent|arrivent|trainent))',
  '(?:j|je n|on|on n|nous n) (?:ai|a|avons) pas (?:encore |toujours )?(?:paye|regle)\\w*|(?:ai je|a t on) pas (?:encore )?(?:paye|regle)\\w*|echeances? (?:(?:de|des|du|d|mes|les) )*(?:fournisseurs?|factures?)',
  '(?:unpaid|outstanding|overdue|open|pending|late) (?:supplier )?(?:bills?|invoices?)|(?:bills?|invoices?) (?:(?:that|which) )?(?:(?:are|is|still|i) )*(?:to (?:be )?pa(?:y|id)|due|overdue|outstanding|unpaid|open|pending|not (?:yet )?paid|(?:haven t|have not|didn t) (?:yet )?pa(?:y|id))|(?:i|we) (?:haven t|have not|didn t) (?:yet )?pa(?:y|id)|(?:haven t|have|didn t) (?:i|we) (?:not )?(?:yet )?pa(?:y|id)',
  '(?:ba9i|baqi|mazal|mazel) (?:ana )?ma ?khe?ll?e?st\\w*|ma ?khe?ll?e?stch\\w*|(?:l)?(?:facturat|factures?|fwater|fatourat) (?:li |lli )?(?:(?:ba9in|ba9yin|ba9i|mazal|mazalin) )+(?:ma ?t?khe?ll?\\w*)?',
].join('|'), '(?:باقي|مازال) (?:انا )?ما ?خلصت\\S*|ما ?خلصتش|(?:فاتورات|فواتير|فاكتورات|فاتوره|فاكتوره) (?:اللي |لي |التي )?(?:باقي\\S*|مازال\\S*|ما ?تخلص\\S*|لم|(?:ال)?غير|المستحق\\S*|المتاخر\\S*|المعلق\\S*|المتبقي\\S*|للاداء|للدفع)|لم (?:ادفع|اسدد|اود)(?:ها|هم)?');
/* « srm facture échue ou pas », « فواتير … غير المؤداة » : le mot peut être loin de « facture » */
export const OVERDUE = M('echue?s?|impayee?s?|overdue|unpaid|outstanding', '(?:ال)?غير (?:ال)?(?:مودا\\S*|مخلص\\S*|خالص\\S*|مسدد\\S*|مدفوع\\S*)');
/* « facture pas encore payée », « acheté à crédit » : une dette qu'on note. */
const LATER = M('a credit|on credit|sans payer|(?:je |j )?(?:paierai|payerai|payer|regler|paye|pay|paying) (?:plus tard|later|apres)|pas (?:encore )?(?:paye|regle)\\w*|non (?:paye|regle)\\w*|impaye\\w*|a (?:payer|regler)|to pay|not paid|unpaid|due|b ?(?:l)?(?:kridi|credi|credit)|nkhelles\\w* men be3d|ma ?khe?ll?e?st\\w*', 'بالكريدي|بالدين|بلا ما نخلص\\S*|(?:باقي )?ما ?خلصت\\S*|ما ?خلصتش|غير (?:ال)?(?:مدفوع|موداه|مسدد)\\S*|للاداء|نخلص\\S* من بعد|سادفع\\S* لاحقا');
const BOUGHT = M('ach?et\\w*|recu\\w*|livr\\w*|pris|bought|purchased|received|got|delivered|chri[tn]a?|khdi[tn]a?|jatni|jabou?li|wsla?tni', 'شريت|شرينا|خديت|خدينا|جاتني|وصلاتني|توصلت|اشتريت|اشترينا|استلمت');
/* « j'ai réglé Distrib », sans montant : tout ce qu'on lui doit. */
const PAIDUP = M('(?:j ai|on a|nous avons|je viens de|on vient de) (?:deja |bien |enfin |tout |juste )*(?:paye\\w*|regle\\w*|solde\\w*)|(?:i|we) (?:(?:ve|have|just|already|finally) )*(?:paid|settled|cleared)|khe?ll?e?ss?[tn]a?', 'خلصت|خلصنا|دفعت|دفعنا|اديت|سددت|سددنا|اديت ما علي|سددت ما علي|دفعت ما علي|خلصت اللي عليا');
const PAYIT = /^ ?(?:paye[rz]?|regle[rz]?|solde[rz]?|pay|settle|clear|khelle?s|n?khelle?s|خلص|سدد|ادفع|نخلص) /;
/* « que dois-je payer cette semaine ? » : tout, les salaires et les impôts avec. */
const PAYWHAT = M('(?:il )?(?:faut|faudra|va falloir) (?:que je )?(?:payer|paye|regler|regle) quoi|quoi (?:payer|regler)|que faut il (?:payer|regler)|(?:que|quoi|combien|qu est ce que|ce que) (?:est ce que )?(?:je |on )?(?:dois|doit)(?: je| on)? (?:payer|regler|sortir)|(?:je|on) (?:dois|doit) (?:payer|regler) (?:quoi|combien)|quels? (?:sont )?(?:les |mes )?(?:paiements?|reglements?|sorties)|what (?:do i|should i|must i|do we) (?:have to |need to )?pay|what (?:is|s|are) (?:there )?(?:to pay|(?:my |the )?(?:upcoming |next )?payments?)|(?:upcoming|coming) payments?|(?:chno|achno|ch7al) (?:khassni|khasni) nkhe?ll?e?s', '(?:شنو|اشنو|شحال) خاصني نخلص|(?:ماذا|ما الذي|كم) (?:يجب|علي) (?:علي )?(?:ان )?(?:ادفع|اودي|اسدد)');

const CHEQUE = M('cheques?|checks? (?:to|i|we|from|for|that|given|received|not)|lcn|lettres? de change|effets? (?:de commerce|a (?:payer|recevoir|encaisser))|bills? of exchange|post ?dated', 'شيك|شيكات|شيكاتي|كمبيال\\S*|الشيكات'), BYCHEQUE = M('(?:par|en|by|with|b|avec) (?:un |a |l )?cheques?', 'بالشيك|بشيك|بالشيكات');
const OFWHO = /(?:ch[èe]ques?|cheques?|checks?|شيك\S*)\s+(?:de\s+|d['’]|du\s+|of\s+|from\s+|dyal\s+|ديال\s+)([^\d,.;!?؟]{2,40})/iu;
const GIVEN = M('donne\\w*|emis\\w*|emet\\w*|signe\\w*|fait\\w*|fournisseurs?|debit\\w*|pass(?:e|ent|er|era|eront)|sort\\w*|sign\\w*|gave|given|issued|wrote|written|suppliers?|clear\\w*|come out|3ti[tn]a?|derthom|dert', 'عطيت\\S*|عطينا\\S*|درت\\S*|كتبت\\S*|اعطيت\\S*|سلمت\\S*|مورد\\S*|تدوز|غيدوز\\S*'), GOT = M('recu\\w*|clients?|encaiss\\w*|depos\\w*|remettre|remise|received|customers?|cash(?: in)?|deposit\\w*|bank|banque|got|ndepos\\w*|nsre?f\\w*|jaw?ni|kliyan', 'توصلت\\S*|استلمت\\S*|زبون|زبناء|نصرف\\S*|نحط\\S*|للبنك|البنك|كليان\\S*');
/* « j'ai donné », « j'ai fait », « j'ai signé » un chèque : un paiement, au jour écrit dessus. */
const GAVE = M('donne\\w*|fait|emis|signe\\w*|remis|laisse\\w*|gave|given|wrote|issued|signed|3ti[tn]a?|dert|derna|ktebt', 'عطيت\\S*|عطينا\\S*|درت|درنا|كتبت\\S*|اعطيت\\S*|سلمت\\S*|حررت');
const BOUNCED = M('impayes?|rejet\\w*|sans provision|refuse\\w*|revenus?|retourne\\w*|bounced?|returned?|rejected|unpaid|rje3\\w*|bla (?:rasid|provision)', '(?:بدون|بلا) رصيد|رجع\\S*|مرفوض\\S*|راجع\\S*');

const NOTE = M('ajout\\w*|enregistr\\w*|noter?|saisi\\w*|add|record|zid\\w*|sejj?el\\w*', 'زيد|سجل|اضف|ضيف');
const SOLD = M('ventes?|vendu\\w*|sales?|sold|(?:l)?mabi3at|bi3\\w*|chiffre|recettes?|revenue|encaisse(?:s|ments?)?(?= (?:par|en|by))', 'مبيعات\\S*|بعت|بعنا|رقم المعاملات|المداخيل');
/* « est-ce que je dois payer Distrib ? », « should I pay Distrib? » : son compte. */
const MUSTPAY = M('(?:dois|doit|devons|devrais|faut(?: il)?|should|must|need|have|do) (?:je |on |il |i |we )*(?:to )?(?:encore )?(?:payer|regler|pay|settle)|(?:wach|wash) (?:khassni |khasni |3li?ya )?n?khe?ll?e?s\\w*|(?:ch7al|chhal|chno|achno|chnou) (?:li |lli |ba9i )?(?:kh[ae]?ss?\\w*|lazem\\w*) n?(?:khe?ll?e?a?s\\w*|3ti\\w*)', '(?:واش|هل) (?:خاصني |علي |يجب |ان )*(?:نخلص|ادفع|اسدد)\\S*|(?:شحال|شنو|كم|ماذا) (?:اللي |باقي )?(?:خاص\\S*|يجب|علي|لازم\\S*) (?:علي )?(?:ان )?(?:نخلص|ندفع|ادفع|اسدد|اودي|نعطي)\\S*');
/* « il reste combien à payer à Distrib ? », « sa facture est à payer quand ? » */
const LEFTPAY = M('rest\\w* .{0,16}(?:a )?(?:payer|regler)|(?:combien|cb) (?:il )?(?:me |nous )?reste|left (?:to pay|with|for)|still (?:to pay|owed?)|ba9i\\w* .{0,8}(?:ch7al|3li?ya|3lia)|ch7al ba9i\\w*|(?:est |sont )a (?:payer|regler)|echeances?|solde', 'باقي\\S* .{0,8}(?:شحال|عليا)|شحال باقي\\S*|المتبقي|كم (?:بقي|تبقي)|رصيد');
const NOTMINE = ['vat', 'tax', 'cnss', 'declare', 'ae', 'salary', 'loan', 'client', 'goal', 'minimum', 'team', 'flat'];
const SOON = /^(?:today|tomorrow|this_week|this_weekend|next_week|this_month|rest_of_month|next_month|next_\w+day)$/;
/* Une date devant nous, ou la période en cours : « d'ici là ». */
export const near = (k, today) => SOON.test(k) || (/^\d{4}-\d{2}(?:-\d{2})?$/.test(k) && k >= today.slice(0, k.length) && (Date.parse(k.length === 7 ? k + '-01' : k) - Date.parse(today)) / 864e5 < 62);
const HOW = [['cash', 'cash'], ['card', 'card']], BANK = M('virement|transfer|wire', 'تحويل|بتحويل');
const wayOf = ({ has, say }) => (HOW.find(([k]) => has(k)) || [])[1] || (say(BANK) ? 'transfer' : say(CHEQUE) ? 'cheque' : undefined);

/* Le nom d'une maison que Kiwi ne connaît pas encore : « … à Atlas Froid pour le 15 ». */
const TO = /(?:^|\s)(?:à|a|chez|to|from|de|au|aux|l|لـ|ل|من عند|عند|mn 3nd|men 3end)\s+([^\d,.;!?]{2,40}?)(?=\s+(?:pour|avant|d['’]ici|jusqu|par|en|le|la|by|before|on|due|until|qui|que|pas|non|à|9bel|قبل|حتى|يوم|على|بـ?|غير|باقي)(?:\s|$)|\s+\d|[,.;!?]|$)/iu;
const LEAD = /^(?:(?:la|le|les|mon|ma|mes|the|my)\s+|l['’])/i;
/* Le nom tel qu'il est écrit : sans la date qui suit, sans les petits mots. « à Atlas Froid » n'est pas « Froid Service Maroc » : quand
 * la phrase porte un mot que la fiche n'a pas, on garde ce qui est écrit, et la carte le montre avant d'enregistrer. */
function typed(c) {
  const m = TO.exec(c.raw), here = new Set(tokens(c.rest)), out = []; if (!m) return '';
  for (const w of m[1].trim().replace(LEAD, '').split(/\s+/)) { const t = tokens(norm(w)); if (!t.length || t.some((x) => !here.has(x) || (FILLER.has(x) && x.length < 4) || (out.length && whole(CHEQUE, x)))) break; out.push(w); } return tokens(norm(out.join(' '))).every((x) => whole(CHEQUE, x) || FILLER.has(x)) ? '' : out.join(' ');
}
/* « avant fin décembre » : dix jours pour une vente, une échéance ici, donc son dernier jour. « avant fin janvier », dit en décembre, est à venir. */
const BYTHEN = M('avant|d ici|jusqu\\w*|before|by|until|9bel|qbel|7tal|7etta|a payer|a regler|to pay', 'قبل|حتي|الي');
const BEFORE = / (?:avant|before|9bel|qbel|قبل) /, MONTHEND = / (?:fin|end|lekher|lakher|akher|akhir|lakhir) | (?:ال)?(?:نهايه|اخر|لاخر) /;
export function dueBy(c) {
  const { P, W, s0 } = c, last = (k) => (/^\d{4}-\d\d-\d\d\.\.(\d{4}-\d\d-\d\d)$/.exec(k) || [])[1], ok = (k) => (k && near(k, W.today) ? k : undefined); if (!P) return undefined;
  /* « avant janvier » s'arrête au 31 décembre ; « avant fin janvier » va jusqu'au 31. */
  const short = (k) => { if (!k || !/^\d{4}-\d\d$/.test(k) || k <= W.today.slice(0, 7) || !BEFORE.test(s0) || MONTHEND.test(s0)) return k; const d = new Date(k + '-01T00:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
  return short(ok(P)) || ok(last(P)) || (/^\d{4}-\d\d(?:$|-)/.test(P) && c.say(BYTHEN) ? when(s0, W.today, { future: true }).found.map((x) => short(ok(x.key) || ok(last(x.key)))).find(Boolean) : undefined);
}
const near1 = (a, b) => a === b || (a.length > 3 && (b.startsWith(a) || a.startsWith(b) || lev(a, b) < 2));
function maker(c) { const sup = c.supplier(), t = typed(c); if (!sup) return t || undefined; const own = tokens(norm(sup.names[0])); return t && tokens(norm(t)).some((w) => !FILLER.has(w) && !own.some((o) => near1(w, o))) ? t : sup.names[0]; }
/* Un jour qui n'est pas passé : l'échéance d'une facture. */
const dueOf = (c) => { const f = when(c.s0, c.W.today, { future: true }).found.find((x) => /^\d{4}-\d{2}-\d{2}$|^(?:today|tomorrow|next_\w+day|next_week|next_month|rest_of_month|\d{4}-\d{2})$/.test(x.key)); return f && !(f.key.length === 10 && f.key < c.W.today) ? f.key : undefined; };

/* La date d'un chèque : dans les six mois. « Un chèque du 15 novembre », dit en décembre, est passé. */
const dated = (c) => { const d = dueOf(c); return d && !(/^\d{4}-/.test(d) && Date.parse(d.length === 7 ? d + '-01' : d) - Date.parse(c.W.today) > 200 * 864e5) ? d : undefined; };

/* ── dire : « je dois 3 000 à X », « facture pas encore payée », « j'ai réglé X » ── */
export function owingDo(c, go) {
  const { has, say, dh, any, iff, s0 } = c, paper = say(CHEQUE); if (iff || /\?/.test(s0) || has('howmuch', 'who', 'why', 'where') || (has('which') && !/(?:اديت|سددت|دفعت|خلصت)\S* ما (?:كان )?علي/.test(s0)) || (has('when') && !paper)) return null; /* « أديت ما علي » : « ce que je dois », pas « quoi ? » */
  const sup = c.supplier(); if (has(...NOTMINE.filter((k) => k !== 'loan' && !(sup && k === 'salary')))) return null; /* « 3000 l Distrib », « 3000 l 15 janvier » : le « l » de la darija, pas des litres. */
  const strong = (x) => ({ ...x, strong: true }), sums = [...any, ...[...c.rest.matchAll(/(?<![a-z\d.])(\d+(?:\.\d+)?) l\s+(?=\S)/g)].map((m) => +m[1])], amount = dh[0] ?? (sup || (paper && (say(GAVE) || say(PAIDUP))) ? sums.find((v) => v >= 20 && v < 1e6) : undefined), bill = has('bill') || say(BOUGHT) || c.has('expense');
  if (paper && !say(GOT) && !say(SOLD) && !say(NOTE) && !say(UNPAID) && !say(BOUNCED) && (amount > 0 ? sup || say(GAVE) || say(PAIDUP) : sup && say(PAIDUP))) {
    const who = maker(c), due = dated(c), day = !due && /^\d{4}-\d\d-\d\d$|^yesterday$/.test(c.P || '') ? c.P : undefined; if (who) return strong(go('change', { kind: 'pay', supplier: who, amount, method: 'cheque', due: due === 'today' ? undefined : due, date: day }, null, 0.92));
  }
  if (amount > 0 && ((say(IOWE) && !say(PAIDUP)) || (say(LATER) && bill)) && !has('sale', 'order', 'remind')) {
    return strong(go('change', { kind: 'owe', amount, supplier: maker(c), due: dueOf(c) }, null, 0.92));
  }
  if (sup && amount == null && (say(PAIDUP) || PAYIT.test(s0)) && !say(UNPAID) && !has('sale', 'order', 'price', 'stock')) return go('change', { free: 1, kind: 'pay', supplier: sup.names[0], method: wayOf(c), date: c.P === 'yesterday' || c.P === 'today' || /^\d{4}-\d\d-\d\d$/.test(c.P || '') ? c.P : undefined }, null, 0.9);
  if (sup && amount > 0 && !dh.length && !any.includes(amount) && say(PAIDUP)) return go('change', { free: 1, kind: 'expense', amount, supplier: sup.names[0], method: wayOf(c) }, null, 0.9);
  if (sup && amount > 0 && PAYIT.test(s0) && !has('sale', 'order', 'price', 'stock')) return go('change', { free: 1, kind: 'pay', amount, supplier: sup.names[0], method: wayOf(c) }, null, 0.9);
  return null;
}
/* ── « 40 000 dh suffisent pour tout payer ? », « je peux payer tout le monde avec 18 000 ? », « combien il me faut ? » ──
 * Un montant dit ici est ce qu'on a, sauf s'il suit « payer » ou « une facture de » : là, c'est ce qu'il faut payer. */
const PAYS = M('payer|paye|regler|pay|settle|n?khe?ll?[ae]?ss?|khlass|tresorerie|cash ?flow|make payroll|bills|charges', 'نخلص\\S*|خلاص|ادفع|دفع|لدفع|لاداء|اداء|نؤدي|اؤدي|تسديد|السيوله|سيوله|الخزينه|التريزوري'), EVERY = M('tout|tous|toutes|everyone|everybody|everything|all|kolchi|kolhom|koulchi', 'كلشي|كل|كلهم|الجميع|الكل'), ABLE = M('peux|peut on|pourrai|pourrais|pouvons|puis je|can|could|will|n9der|ne9der|n9edro', 'نقدر|استطيع|يمكنني|واش نقدر|اقدر'), NEED = M('me faut|nous faut|faut il|besoin|need|khassni|khassna|khass', 'احتاج|نحتاج|يلزمني|يلزم|خاصني|خاصنا');
const TOPAY = /(?:payer|paye|regler|pay|khe?ll?e?ss?|facture|bill|cheque|نخلص|ادفع|دفع|فاتوره|شيك|نؤدي)(?: (?!tout|all|every|kolchi|avec|with|b\b|كلشي|كل|ب)\S+){0,2} \d/, HOLD = M('caisse|tiroir|till|drawer|banque|bank|compte|account|liquide|cash|poche|coffre|lbanka|lcaisse|sandou9', 'البنك|البنكه|الصندوق|كاش|الحساب|نقدا');
/* « 22 000 en banque et 3 000 en caisse » : 25 000. */
export const held = ({ say, dh, any }) => { const L = dh.length ? dh : any.filter((v) => v >= 500 && !(v > 2000 && v < 2100)); return L.length > 1 && say(HOLD) ? L.reduce((t, v) => t + v, 0) : L[0]; };
const MONEY = M('argent|sous|fric|money|cash|funds|flous|lflous|treso\\w*', 'فلوس|الفلوس|المال|كاش|السيوله'), HAVE = M('ai je|j ai|est ce que j ai|i have|do i have|have i|3endi|3ndi', 'عندي|لدي');
export function enoughAsk(c, go) {
  const { has, say, P, W, dh, any, s0 } = c, until = dueBy(c), holds = say(M('tiens|tient|tenir|tiendr\\w+', 'نصمد')) || / (?:will|can|could|do) (?:i|we|it|this|that) (?:last|hold|make it|survive) /.test(s0);
  if (has('item', 'stock', 'client') || (has('sale') && !holds) || c.item() || c.ingredient() || c.supplier()) return null;
  /* « combien je dois payer de TVA pour novembre ? » : le montant de la TVA, pas la caisse. */
  if (has('vat', 'tax', 'cnss') && !has('enough', 'salary', 'charge') && !say(EVERY) && !dh.length && !holds) return null;
  const owed = has('salary', 'charge', 'vat', 'tax', 'supplier') || say(EVERY) || say(M('bills|rent|loyer', 'الكراء|الفواتير|الاجور')), pays = say(PAYS) || has('paid');
  const asks = has('enough') ? pays || owed || (until && say(MONEY)) : pays && (owed || has('team')) && say(HAVE) && say(MONEY) ? true : holds ? until || dh.length : owed && ((dh.length && say(M('ca passe|passera|ca va passer', 'يدوز|كيدوز'))) || (say(PAYS) && !say(BANK) && !has('how') && ((say(ABLE) && (say(EVERY) || dh.length)) || (say(NEED) && has('howmuch'))))); if (!asks) return null;
  const mine = TOPAY.test(s0) || say(NEED) ? undefined : held(c);
  return go('cash_ahead', { until, cash_now: mine }, null, 0.92, { whole: true });
}
/* ── demander ── */
/* « كيسالني كريم » : c'est lui qui attend de l'argent. */
const KAYSAL = M('k[ae]?y?t?sa?lni|kaysalna|kaytsalni|ysalni', 'كيسالني|كيسالنا|كتسالني|يسالني'), HEISOWED = M('k[ae]?y?t?sa?lni|kaysalna|kaytsalni|ysalni|i owe|we owe|(?:je|j|on|nous) (?:lui |leur )?(?:dois|doit|devons)(?! (?:lui |leur |encore )*(?:payer|verser|regler|donner))', 'كيسالني|كيسالنا|كتسالني|يسالني');
export function owingAsk(c, go, odd = []) {
  const { has, say, P, W } = c, until = dueBy(c), past = P && !until;
  if (say(CHEQUE) && !say(BYCHEQUE) && !say(SOLD) && !say(NOTE) && !has('how', 'vat', 'tax', 'expense')) {
    const ahead = until || (past && near(dated(c) || '', W.today) ? dated(c) : undefined); if (past && !ahead) return null; const bad = say(BOUNCED), got = say(GOT), gave = say(GIVEN), who = [c.supplier(), c.client()].filter(Boolean).sort((x, y) => (y.full ? 1 : 0) - (x.full ? 1 : 0))[0], lost = odd.filter((w) => !whole(GIVEN, w) && !whole(GOT, w)), m = !who && lost.length ? OFWHO.exec(c.raw) : null, name = who ? who.names[0] : m && tokens(norm(m[1])).some((w) => lost.includes(w)) ? m[1].trim().replace(LEAD, '') : undefined;
    return go('cheques', { free: 1, name, what: bad ? undefined : gave && !got ? 'given' : got && !gave ? 'received' : undefined, until: bad ? undefined : ahead }, bad ? 'bounced' : null, name ? 0.86 : 0.9 - 0.13 * lost.length);
  }
  const sup = c.supplier(); if (has(...NOTMINE.filter((k) => !(sup && k === 'salary')))) return null;
  if (sup && (say(MUSTPAY) || say(LEFTPAY)) && !past) return go('owed', { supplier: sup.names[0] }, null, 0.9);
  /* « combien je dois à Omar ? » : quelqu'un de l'équipe, c'est sa paie. Un client : ce n'est pas ce que doit la boutique à ses fournisseurs. */
  if (!sup && !has('supplier', 'bill') && (say(IOWE) || say(MUSTPAY))) { const p = c.person(), k = c.client(), names = new Set([p, k].flatMap((x) => (x ? x.said : []))); /* « كريم » est quelqu'un avant d'être de la crème */ if ((!names.size && (c.ingredient() || c.item())) || tokens(c.rest).some((w) => !names.has(w) && goodsWord(w))) return null; if (p && p.full) return go('salary', { person: p.names[0] }, null, 0.88); if ((p || k) && !say(HEISOWED)) return null; if (k || p) return go('owed', { free: 1, supplier: (k || p).names[0] }, null, 0.86); const t = typed(c) || (say(KAYSAL) && odd.length < 4 ? c.typed(odd) : ''); if (t && tokens(norm(t)).some((w) => odd.includes(w))) return go('owed', { free: 1, supplier: t }, null, 0.86); if (odd.length) return null; }
  if (!say(IOWE) && !say(UNPAID) && !((sup || has('bill')) && say(OVERDUE)) && !(has('debt') && (has('supplier') || sup && sup.full))) return say(PAYWHAT) && until && !has('charge', 'bill', 'supplier') ? go('cash_ahead', { until }, 'bills', 0.86) : null;
  if (!sup && say(PAYWHAT) && until && !has('bill', 'supplier')) return go('cash_ahead', { until }, 'bills', 0.86);
  if (past || has('sale', 'order', 'price') || (!sup && (c.client() || c.person() || {}).full)) return null;
  return go('owed', { supplier: sup ? sup.names[0] : undefined, until: sup ? undefined : until }, has('late') ? 'late' : null, 0.92);
}
/* ── la suite ── « et Distrib ? », « et la semaine prochaine ? », « 40 000 », « par chèque », « non, 2 500 ». Rien d'autre dans la
 * phrase : « j'ai payé 300 de gaz » après une fiche est une autre dépense, pas un autre montant. */
const GLUE = M('et|and|w|wa|o|alors|non|no|nn|nope|plutot|en|fait|actually|rather|instead|c|est|etait|ca|it|s|was|is|pour|for|before|avant|by|with|avec|b|f|l|li|j|ai|je|i|have|had|got|ve|dans|sur|on|at|now|maintenant|daba|compte|banque|bank|account|caisse|till|tiroir|drawer|tout|total|environ|about|around|only|seulement|juste|just|3ndi|andi|3ndna|what|about|same|pareil|ceux|celui|celles?|those|ones|the|que|that|si|if|ila', 'و|لا|بل|عندي|لدي|عندنا|في|ف|ب|البنك|الصندوق|الكيسا|الحساب|دابا|الان|تقريبا|غير|فقط|ل|علي|من|عند|ديال|هو|كان|ماذا|عن|هاد|اللي|لي|الا|اذا');
const NOPE = /^ ?(?:non|no|nn|nope|plutot|en fait|actually|correction|لا|بل|ماشي) /, ONLYCHEQUE = /^ ?(?:(?:non|no|c est|c etait|it was|plutot|un|a|par|en|by|b) )*cheque ?$/;
/* « pas encore », « je la paierai le 15 », « mazal ma khellestha » : la dépense de la fiche devient une facture à payer. */
const STILL = M('ne|l|la|pas|encore|plus tard|later|not|yet|paye\\w*|regle\\w*|paid|due|payer|regler|paierai|payerai|reglerai|will|pay|date|echeance|credit|kridi|mazal|mazel|ba9i|ba9a|ma|be3d|ghadi|ghan|(?:ma ?|ghan)?khe?ll?e?s\\w*', 'باقي|باقه|مازال|زال|خلصت\\S*|نخلص\\S*|ما|لم|اؤد\\S*|ادفع\\S*|ساؤدي\\S*|سادفع\\S*|بعد|ليس|غادي'), PAYLATER = M('(?:paierai|payerai|reglerai)|i ll pay|will pay|ghan ?khe?ll?e?s\\w*|ghadi nkhe?ll?e?s\\w*|lm? ?tkhelles\\w*', 'ساؤدي\\S*|سادفع\\S*|غادي نخلص\\S*|غنخلص\\S*|لم اؤد\\S*|لم ادفع\\S*|ما خلصت\\S*'), NOTYET = /^ ?(?:(?:non|no|la|لا) )?(?:pas encore|not yet|mazal|ba9i|ليس بعد|مازال|ما زال|باقي)(?: ?[.!])? *$/;
export function owingNext(c, last, put) {
  const { say, has, P, W, dh, any, s0 } = c, n = last.name, a = last.args || {}, yes = () => true; if (!/^(?:owed|cheques|cash_ahead|change)$/.test(n) || (n === 'change' && !/^(?:expense|pay|owe)$/.test(a.kind))) return null;
  const still = a.kind === 'expense' && !/[?؟]/.test(s0) && !has('howmuch', 'who') && (say(LATER) || say(PAYLATER) || say(UNPAID) || NOTYET.test(s0));
  if (!NOPE.test(s0) && !still && (owingDo(c, yes) || (n !== 'owed' && n !== 'cheques' && owingAsk(c, yes)))) return null;
  const sup = c.supplier(), until = dueBy(c), sum = dh[0] ?? any.find((v) => v >= 10), mine = new Set(sup ? sup.said : []), extra = n === 'cheques' ? [CHEQUE, GIVEN, GOT] : n === 'change' ? [BANK, M('cash|especes?|liquide|cartes?|cards?|cheques?|bancaires?|tpe', 'كاش|نقد(?!ر)\\S*|الكارط|كارط|بطاقه|شيك'), ...(NOPE.test(s0) ? [M('paye\\w*|regle\\w*|paid|dois|owe', 'خلصت|دفعت')] : []), STILL, ...(still ? [UNPAID, LATER, PAYLATER] : [])] : [];
  if (tokens(c.rest).some((w) => !/^\d/.test(w) && w !== 'dh' && !mine.has(w) && !FILLER.has(w) && !whole(GLUE, w) && !extra.some((r) => whole(r, w)))) return null;
  if (n === 'owed') return sup || until ? put({ supplier: sup ? sup.names[0] : undefined, until: sup ? undefined : until }, null) : null;
  if (n === 'cheques') return say(GIVEN) || say(GOT) || until ? put({ what: say(GIVEN) ? 'given' : say(GOT) ? 'received' : a.what, until: until || a.until }, null) : null;
  if (n === 'cash_ahead') return sum != null || until ? put({ cash_now: sum ?? a.cash_now, until: until || a.until }, null) : null;
  const x = {}, w = say(CHEQUE) ? (say(BYCHEQUE) || ONLYCHEQUE.test(s0) ? 'cheque' : undefined) : wayOf(c), day = P === 'today' || P === 'yesterday' || /^\d{4}-\d\d-\d\d$/.test(P || '') ? P : undefined;
  if (sum != null) x.amount = sum; if (w && a.kind !== 'owe') x.method = w; if (sup) x.supplier = sup.names[0];
  const d = dueOf(c); if (a.kind === 'owe') { if (d) x.due = d; } else if (d && d !== 'today' && (w || a.method) === 'cheque' && a.kind === 'pay') x.due = d; else if (day) x.date = day;
  if (still && !w) Object.assign(x, { kind: 'owe', method: undefined, date: undefined, due: d || undefined });
  return Object.keys(x).length ? put(x, null) : null;
}
/* Ce que l'on reconnaît à coup sûr. « sortir », « passer », « donner » n'en sont pas : ailleurs qu'autour d'un chèque, ils ne disent rien. */
export const OWING = [IOWE, UNPAID, OVERDUE, LATER, PAIDUP, PAYWHAT, MUSTPAY, LEFTPAY, CHEQUE, BOUNCED, PAYS, NEED];
