/* Kiwi AI · « monte le burger à 58 et le cheesecake à 32 » quand le burger est déjà à 58 : on le dit, on ne l'oublie pas. */
export function alreadyWords(f, u, lang) {
  const A = (f && f.already_at_that_price) || []; if (!A.length || !f.proposal) return ''; const all = u.list(A.slice(0, 3).map((x) => `**${x.item}** (${u.m(x.price)})`)), more = A.length > 1;
  return { fr: ` Déjà au bon prix : ${all}.`, en: ` Already at that price: ${all}.`, ar: ` ${more ? 'أثمنتها كما طلبت من قبل' : 'ثمنه كما طلبت من قبل'}: ${all}.`, dj: ` ${more ? 'هادو ديجا بهاد الثمن' : 'هادا ديجا بهاد الثمن'}: ${all}.`, az: ` Déjà b had taman: ${all}.` }[lang] || '';
}
