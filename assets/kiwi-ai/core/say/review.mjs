/* Kiwi AI · la carte passée en revue : retirer, revoir un prix, mettre en avant. `parts` : les trois phrases de la langue, vides quand
 * la revue n'a rien trouvé pour elles. On répond sur la partie demandée ; si elle est vide, on le dit pour elle seule, puis ce que la
 * revue a trouvé quand même (la fiche dessous le montre). « Rien à changer » : seulement quand les trois sont vides. */
const NONE = {
  fr: { remove: 'Rien à retirer.', reprice: 'Aucun prix à revoir.', push: 'Rien de plus à mettre en avant.', all: 'Rien à changer : tout se vend et tout rapporte.' },
  en: { remove: 'Nothing to remove.', reprice: 'No price to review.', push: 'Nothing more to push.', all: 'Nothing to change: everything sells and everything pays.' },
  ar: { remove: 'لا شيء يستحق الحذف.', reprice: 'لا ثمن يستحق المراجعة.', push: 'لا شيء يستحق ترويجا أكثر.', all: 'لا شيء يحتاج إلى تغيير: كل شيء يباع وكل شيء يربح.' },
  dj: { remove: 'ما كاين ما يتحيد.', reprice: 'ما كاين حتى ثمن خاصو يتراجع.', push: 'ما كاين ما تزيد تبيّن.', all: 'ما كاين ما يتبدل: كلشي كيتباع وكلشي رابح.' },
  az: { remove: 'Ma kayn ma yt7eyyed.', reprice: 'Ma kayn 7ta prix khassou ytraje3.', push: 'Ma kayn ma tzid tbeyyen.', all: 'Ma kayn ma ytbeddel: kolchi kaytba3 w kolchi rabe7.' },
};
export function reviewed(what, parts, lang) {
  const found = [parts.remove, parts.reprice, parts.push].filter(Boolean).join(' '), no = NONE[lang];
  return !found ? no.all : parts[what] || [what && what !== 'all' ? no[what] : '', found].filter(Boolean).join(' ');
}
