/* Kiwi AI · la phrase de ce qui ne s'est pas vendu, dans chaque langue (core/unsold.mjs). */
const ARABIC = (l) => l === 'ar' || l === 'dj', few = (n) => n % 100 >= 3 && n % 100 <= 10;
export function unsoldWords(f, { m, n }, lang, P) {
  const U = f.nothing_sold; if (!U) return ''; const k = U.count, all = U.on_sale, L = U.items || [], rest = k - L.length, at = f.among;
  const pieces = { fr: (q) => `${n(q)} en stock`, en: (q) => `${n(q)} in stock`, ar: (q) => `${n(q)} في المخزون`, dj: (q) => `${n(q)} ف السطوك`, az: (q) => `${n(q)} f stock` }[lang], names = L.map((x) => `**${x.item}** (${x.pieces ? pieces(x.pieces) : m(x.price)})`).join(ARABIC(lang) ? '، ' : ', ');
  const more = rest > 0 ? { fr: ` Et ${n(rest)} de plus.`, en: ` And ${n(rest)} more.`, ar: ` و${n(rest)} غيرها.`, dj: ` و ${n(rest)} خرين.`, az: ` W ${n(rest)} khrin.` }[lang] : '', c = { fr: at ? `, dans ${at}` : '', en: at ? `, in ${at}` : '', ar: at ? `، في ${at}` : '', dj: at ? ` ف ${at}` : '', az: at ? ` f ${at}` : '' }[lang];
  const slow = (U.slowest || []).map((x) => `${x.item} (${n(x.sold)})`).join(ARABIC(lang) ? '، ' : ', '), last = slow ? { fr: ` Les plus lents : ${slow}.`, en: ` The slowest: ${slow}.`, ar: ` الأبطأ: ${slow}.`, dj: ` اللي كيتباعو بشوية: ${slow}.`, az: ` Li kaytba3o b chwiya: ${slow}.` }[lang] : '';
  if (!all) return { fr: `Je n’ai aucun article à regarder${c}.`, en: `There is no item to look at${c}.`, ar: `لا يوجد أي صنف لأراجعه${c}.`, dj: `ما كاين حتى صنف نشوفو${c}.`, az: `Ma kayn 7ta article nchoufo${c}.` }[lang];
  if (!U.any_sale) return { fr: `${P}${c}, rien ne s’est vendu du tout.`, en: `${P}${c}, nothing sold at all.`, ar: `${P}${c}، لم يُبع أي شيء.`, dj: `${P}${c} ما تباع والو.`, az: `${P}${c} ma tba3 walo.` }[lang];
  if (!k) return ({ fr: `${P}${c}, tout s’est vendu au moins une fois : ${n(all)} articles sur ${n(all)}.`, en: `${P}${c}, everything sold at least once: all ${n(all)} items.`, ar: `${P}${c}، بيع كل صنف مرة واحدة على الأقل: ${n(all)} ${few(all) ? 'أصناف' : 'صنفا'}.`, dj: `${P}${c} كلشي تباع مرة وحدة على الأقل: ${n(all)} د الأصناف.`, az: `${P}${c} kolchi tba3 merra we7da 3la l2a9al: ${n(all)} d les articles.` }[lang] + last);
  return {
    fr: `${P}${c}, **${k > 1 ? `${n(k)} articles` : '1 article'}** sur ${n(all)} ${k > 1 ? 'ne se sont pas vendus' : 'ne s’est pas vendu'} une seule fois : ${names}.${more}`, en: `${P}${c}, **${n(k)} of your ${n(all)} items** did not sell once: ${names}.${more}`,
    ar: `${P}${c}، **${k === 1 ? 'صنف واحد' : k === 2 ? 'صنفان' : `${n(k)} ${few(k) ? 'أصناف' : 'صنفا'}`}** من أصل ${n(all)} لم ${k === 1 ? 'يُبع' : 'تُبع'} ولو مرة واحدة: ${names}.${more}`, dj: `${P}${c} **${k === 1 ? 'صنف واحد' : `${n(k)} د الأصناف`}** من ${n(all)} ما ${k === 1 ? 'تباعش' : 'تباعوش'} حتى مرة: ${names}.${more}`, az: `${P}${c} **${k === 1 ? 'article wa7ed' : `${n(k)} d les articles`}** men ${n(all)} ma ${k === 1 ? 'tba3ch' : 'tba3ouch'} 7ta merra: ${names}.${more}`,
  }[lang] + last;
}
