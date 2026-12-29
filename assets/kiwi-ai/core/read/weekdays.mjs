/* Kiwi AI · un jour de la semaine, dans la période dont on parle.
 *
 *   « ventes des samedis en novembre »                      les samedis de novembre, pas les huit derniers
 *   « ventes de novembre » → « seulement les samedis »      le même mois, ses samedis
 *
 * La période s'écrit « 2026-11:saturdays » (period.mjs). Passe après la lecture, sur toutes les recherches qui prennent une période. */
const DAYSOF = /^last_\d+_(\w+day|weekend)s$/, WIDE = /^(?:this_(?:month|year|quarter)|last_(?:month|year|quarter|\d+_(?:months|weeks))|\d{4}(?:-\d\d|-?q\d)?|[^:]+\.\.[^:]+|(?:before_)?ramadan(?:_\d{4})?)$/;
/* « les 3 derniers samedis », en suite : trois samedis, on n'en change pas */
const COUNTED = / (?:derniers?|dernieres?|last|past|akher|lekhrin|lakhrin|اخر|الاخيره|اللخرين|اللخره) /;
/* « combien on a vendu les samedis de novembre » : c'est fait, donc un total ; « je vends combien le samedi » : une habitude, donc une moyenne. */
const DONE = / (?:(?:on|j|nous|ils|elles?|il) ?(?:a|ai|avons|ont) (?:\w+ )?(?:vendu\w*|fait\w*|encaisse\w*|gagne\w*|realise\w*)|vendu\w*|did (?:i|we|it|they)|(?:have|has) (?:i|we) (?:sold|made)|we (?:sold|made)|i (?:sold|made)|b3na|b3t|derna|dert|بعنا|بعت|درنا|درت|حققنا) /;
const MEAN = / (?:moyen\w*|average|avg|par (?:jour|samedi|dimanche|vendredi|jeudi|mercredi|mardi|lundi)|per (?:day|\w+day)|a day|each|chaque|every|kol|koul|f lmoyenne|lmoyenne|lmo3addal|المتوسط|متوسط|المعدل|معدل|كل) /;
/* « نهار السبت ف نونبر », « le samedi en novembre » : un jour au singulier et un mois entier, sans rien à comparer */
const LASTDAY = /^last_(\w+day|weekend)$/, NAMED = /^(?:\d{4}-\d\d|last_month|this_month)$/;
const VERSUS = / (?:vs|versus|contre|against|than|que|par rapport|compar\w*|mo9arana|9bal|men|mn|ela|3la|مقارنه|مقابل|من|علي|ضد|و|et|and|w|ou|or|puis|dernier|derniere|passe|last|past|hada|li fat|لي فات|اللي فات|الماضي|الاخير) /;
/* « sbout f novembre » : les samedis, au pluriel de la darija, que le lecteur de dates ne connaît pas. */
const PLURAL = [[/ (?:(?:l|s|d|dyal|f|had|hadok) ?)?(?:s?sbou?te?|sboute|sboutat|(?:ال)?سبوت\S*|السبوته) /, 'saturday'], [/ (?:l|had|hadok)? ?(?:7doud|7dodat|(?:ال)?حدود الاسبوع) /, 'sunday'], [/ (?:l|d|dyal|f|had|hadok)? ?(?:jj?em3at|jj?m3at|jj?oumou3at|(?:ال)?جمعات) /, 'friday']];
const wide = (L) => (L || []).find((x) => WIDE.test(x || ''));

export function inThose(r, c, prev) {
  if (r && c && !r.reply && (r.calls || []).length === 1 && c.ps.length === 2) {
    const k = r.calls[0], a = k.args || {}, day = c.ps.map((x) => LASTDAY.exec(x || '')).find(Boolean), month = c.ps.find((x) => NAMED.test(x || ''));
    if (day && month && k.name === 'sales' && !VERSUS.test(` ${c.s0} `) && !c.has('compare') && [a.period, a.compare].includes(day[0]) && (!a.compare || [a.period, a.compare].includes(month))) { const { compare, ...rest } = a; return { ...r, focus: r.focus === 'compare' ? null : r.focus, missed: undefined, sure: true, conf: Math.max(r.conf || 0, 0.9), calls: [{ ...k, args: { ...rest, period: `${month}:${day[1]}s`, ...(rest.by || rest.item ? {} : { by: 'day' }) } }] }; }
  }
  if (r && c && !r.reply && (r.calls || []).length === 1 && WIDE.test((r.calls[0].args || {}).period || '')) {
    const day = /** @type {any} */ (PLURAL).find(([re]) => re.test(` ${c.s0} `)), k = r.calls[0]; if (day) return { ...r, calls: [{ ...k, args: { ...k.args, period: `${k.args.period}:${day[1]}s`, ...(k.name === 'sales' && !k.args.by && !k.args.item && !k.args.per ? { by: 'day' } : {}) } }] };
  }
  if (!r || !c || r.reply || !(r.calls || []).length || !r.calls.some((k) => DAYSOF.test((k.args || {}).period || ''))) return r;
  const said = wide(c.ps), L = prev && prev.calls && prev.calls[prev.calls.length - 1], held = !said && r.followUp !== false && L && r.calls.some((k) => k.name === L.name) && c.ps.every((x) => DAYSOF.test(x)) && !COUNTED.test(` ${c.s0} `) ? wide([(L.args || {}).period]) : null, base = said || held; if (!base) return r;
  /* le mois et ses samedis : une seule période, rien à comparer, rien de perdu */
  const s = ` ${c.s0} `, total = DONE.test(s) && !MEAN.test(s), alone = !c.has('compare'), M = r.missed || [], freed = said && c.ps.length === 2 && M.length === 1 && M[0] === 'two periods';
  return { ...r, ...((alone && r.focus === 'compare') || (total && r.focus === 'per') ? { focus: null } : {}), ...(freed ? { missed: undefined, sure: true, conf: Math.max(r.conf || 0, 0.9) } : {}),
    calls: r.calls.map((k) => { const { compare, ...a } = k.args || {}, m = DAYSOF.exec(a.period || ''); if (m && total && k.name === 'sales' && a.per === 'day') { delete a.per; if (!a.item && !a.by) a.by = 'day'; } return m ? { ...k, args: { ...a, ...(compare && !alone ? { compare } : {}), period: `${base}:${m[1]}s` } } : k; }) };
}
