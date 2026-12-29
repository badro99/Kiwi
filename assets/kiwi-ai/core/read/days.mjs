/* Kiwi AI · les jours qui ont un nom, et les saisons : « depuis le black friday », « boxing day », « نهار راس العام »,
 * « f sif », « cet hiver ». Le dernier passé pour ce qui s'est vendu, le prochain pour ce qui vient. */
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/* Le lendemain du quatrième jeudi de novembre. */
const blackFriday = (y) => { const w = new Date(Date.UTC(y, 10, 1)).getUTCDay(); return iso(y, 11, 1 + (4 - w + 7) % 7 + 21 + 1); };
const DAYS = [
  [blackFriday, '(?:le |the |l |d |f |fi |du |on |of )?(?:black ?friday|blackfriday|bfriday|vendredi noir)|(?:ال|ف|ف ?ال)?(?:بلاك ?فرايد[ا]?ي|جمعه (?:ال)?(?:بيضا|سودا))'],
  [(y) => iso(y, 12, 24), '(?:le |the |l |d |f |du |on )?(?:(?:reveillon|veille|soir) (?:de |du )?noel|(?:christmas|xmas) eve)'],
  [(y) => iso(y, 12, 26), '(?:le |the |on )?(?:boxing day|lendemain de noel)'],
  [(y) => iso(y, 12, 25), '(?:le |the |on |a |jour de |le jour de |at |for )?(?:noel|christmas(?: day)?|xmas(?: day)?)|(?:عيد |يوم )?(?:نويل|الميلاد)'],
  [(y) => iso(y, 12, 31), '(?:le |the |l |on |du |f )?(?:new year s? ?eve|(?:reveillon|veille) (?:du |de l )?(?:nouvel an|jour de l an|an)|saint sylvestre)|(?:ليله|لايلت) راس (?:ال)?(?:عام|سنه)(?: الجديده?)?'],
  [(y) => iso(y, 1, 1), '(?:le |the |on |pour le |du )?(?:jour de l an|premier de l an|new year s? ?day)|(?:nhar|jour|journee) (?:d |dyal |du |de )?(?:ras (?:l |l)?3am|nouvel an)|(?:نهار|يوم) (?:ديال )?راس (?:ال)?(?:عام|سنه)(?: الجديده?)?'],
  [(y) => iso(y, 2, 14), '(?:la |the |on |a la |pour la |for )?(?:(?:saint|st) valentin|valentine(?: s)?(?: day)?)|(?:عيد |يوم )?(?:الحب|فالانتاين)'],
];
/* « chta » et « الشتا » sont aussi la pluie : il faut « f chta », « had chta ». */
const SEASONS = [
  [6, '(?:cet |l |cette |en |pendant l |durant l |last |this |the |in |in the |had |f |f ?s|s|l ?)*(?:(?<!(?<![a-z])(?:a|ont|ai|as|avons|avez|avait|avaient|aurait|pas|deja|jamais|toujours|bien|tous|toutes) )ete|summer|sif)(?: dernier| passe| li fat)?|(?:هاد |هذا |في |ف|ب)?(?:ال)?صيف(?: (?:الماضي|الاخير|اللي فات|لي فات))?'],
  [12, '(?:cet |l |en |pendant l |last |this |the |in |in the )+(?:hiver|winter)(?: dernier| passe)?|hiver(?: dernier| passe)?|(?:had |f |f)(?:l |ch|l)?(?:chta|chita|chitwa)|(?:هاد |هذا |في |ف)(?:ال)?شت(?:اء?|وه|ويه)'],
  [3, '(?:ce |le |au |pendant le |last |this |in |in the |the )+(?:printemps|spring)(?: dernier| passe)?|(?:في |ف|هاد )(?:ال)?ربيع'],
  [9, '(?:cet |l |en |a l |pendant l |last |this |in |in the |the )+(?:automne|autumn)(?: dernier| passe)?|(?:في |ف|هاد )(?:ال)?خريف'],
];
/* take(expression, (texte) => période), re et today viennent de when.mjs */
const SINCE = '(?:depuis|since|after|apres|mn|men|mnd|من|منذ|بعد) ', EFFECT = / (?:impact|effets?|affect\w*|influenc\w*|saison\w*|season\w*|y2at?t?er|كي?[اي]ثر\S*|تاثير\S*|موسم\S*|ن?دير\S*|n?dir\w*|fais|faire|mets?|mettre|make|launch|lancer?|start) /;
/* « est-ce que je vends plus en été ? » : tous les mois côte à côte. « Lequel s'est le plus vendu cet été » reste cet été. */
const MORETHAN = / (?:plus|moins|mieux|more|less|better|worse|kter|ktar|ktr|9ell|7sen|a7san|اكثر|كتر|كثر|اقل|قل|احسن|حسن) (?:\S+ ){0,2}(?:mn|men|من|than) (?!(?:debut|bdayt|بدايه))/;
const HABIT = / (?:plus|davantage|mieux|moins|more|better|less|kter|ktar|ktr|9ell|7sen|اكثر|كتر|اقل|قل|احسن) /, NAMED = / (?:cet|dernier\w*|passe|last|this|had|fat|vs|versus|ou|or|wla|ola|lequel|quels?|quelles?|which|what|chkon|chno|achmen|20\d\d|هاد|هذا|الماضي|فات|ولا|او|شكون|شنو|اي|ما) /;
export function namedDays(take, re, today, future, text) {
  const y = +today.slice(0, 4), side = (f) => { const now = f(y); return future ? (now >= today ? now : f(y + 1)) : now <= today ? now : f(y - 1); };
  /* « plus que le black friday », « kter mn black friday » : ce jour-là, pas depuis */
  const than = MORETHAN.test(` ${text} `);
  for (const [f, r] of /** @type {any} */ (DAYS)) take(re(`(${SINCE})?(?:${r})(?: (20\\d\\d))?`), (g, from0) => { const from = than ? undefined : from0; const n = /(20\d\d) ?$/.exec(g), d = n ? f(+n[1]) : from ? (f(y) <= today ? f(y) : f(y - 1)) : side(f); return { key: from && d < today ? `${d}..${today}` : d, named: true }; });
  /* « l'effet de l'été », « cet été je vais faire combien » : d'autres réponses s'en chargent, mois par mois. */
  if (future || EFFECT.test(` ${text} `) || HABIT.test(` ${text} `) && !NAMED.test(` ${text} `)) return;
  for (const [m, r] of /** @type {any} */ (SEASONS)) take(re(`((?:depuis|since|mn|men|mnd|من|منذ|مند) (?:le |the )?(?:debut (?:de |du )?|start of |beginning of |bdayt |بدايه )?)?(?:${r})(?: (20\\d\\d))?`), (g, from) => {
    const n = /(20\d\d) ?$/.exec(g), at = (yy) => [iso(yy, m, 1).slice(0, 7), iso(m === 12 ? yy + 1 : yy, (m + 1) % 12 + 1, 1).slice(0, 7)]; let yy = n ? +n[1] : y; if (!n && at(yy)[0] > today.slice(0, 7)) yy--;
    /* une saison en cours s'arrête aujourd'hui */
    const [a, b] = at(yy); return { key: `${a}..${b >= today.slice(0, 7) || from && !than ? today : b}`, season: true };
  });
}
