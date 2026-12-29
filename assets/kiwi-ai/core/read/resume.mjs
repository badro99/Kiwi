/* Une précision garde la question en cours. Un autre indicateur peut reprendre le jour
 * montré à l'écran, mais pas les heures ni le rayon que son outil ne sait pas filtrer. */
import { add, period } from '../period.mjs';
import { motif as M } from './norm.mjs';

const THATDATE = M('ce jour la|cette journee la|ce meme jour|that day|on that date|same day|dak (?:nhar|nhar la)|daknhar|fih|dyal[ou]', 'ذلك اليوم|ذاك اليوم|نفس اليوم|داك (?:ال)?نهار|ديالو|ديالها|فيه');
const PREVWEEK = M('semaine (?:d avant|precedente)|celle d avant|previous week|(?:one|week) before|(?:l?li )?9bel (?:mnha|menha)|simana li fatet', 'اسبوع السابق|سيمانه (?:لي|اللي) فاتت|(?:لي|اللي|التي) قبل(?:ها| منها)');
const SAMEWEEKDAY = M('meme|same|nefs|nafs', 'نفس');
const LASTYEARW = M('mieux|moins bien|plus que|better|worse|more than|a?7san|7sen|kter|ktar', 'احسن|افضل|اكثر|كتر|اقل');
const SUPONLY = M('only|just|seulement|uniquement|juste|ghir|ghi|show me|montre moi|werini', 'غير|غي|فقط|وريني|ارني|اعرض');
const NEWSECTION = M('et|aussi|egalement|pareil|idem|and|also|too|same|what about|w|o|7ta|ta', 'و|كذلك|ايضا|حتي|نفس');
const HOURGRID = M('par heure|heure par heure|by hour|hour by hour|hourly|each hour|per hour|kol sa3a|b sa3a', 'حسب الساعه|بالساعه|ساعه بساعه|كل ساعه|لكل ساعه');
const DAYGROUPS = M('en semaine|(?:vs|contre|versus) (?:la )?semaine|(?:week|working) ?days|jours? (?:ouvres?|de semaine)|f (?:wst|west) simana', 'ايام (?:ال)?(?:اسبوع|عمل)|وسط (?:ال)?سيمانه');
const CHECKWEEK = M('week ?ends?|fin de semaine|wikand|wikend', 'ويكاند|نهايه الاسبوع|ويك اند');
const HOURTEXT = M('heures?|hours?|sa3a', 'ساعه|ساعات');
const SALEDAY = /^last_(?:mon|tues|wednes|thurs|fri|satur|sun)day$/;

export function resumeScope(r, c, prev, less) {
  if (!r?.sure || !c || r.calls?.length !== 1) return r;
  const k = r.calls[0], a = k.args, last = prev?.calls?.length === 1 && prev.calls[0], b = last?.args, { has, s0, P, W } = c;
  const put = (args, focus = r.focus, name = k.name) => ({ ...r, calls: [{ name, args }], focuses: undefined, focus });
  if (last?.name === 'supplier_prices' && k.name === 'sales' && a.item && !has('sale', 'did', 'ticket', 'best') && (c.ingredient() || c.say(SUPONLY))) {
    const g = c.ingredient(); if (!g?.full || g.names.length !== 1 || a.hours || a.seller || a.channel) return less(r);
    return put({ ...b, item: g.names[0], ...(P ? { period: P } : {}) }, null, last.name);
  }
  if (last?.name === 'sales' && /^(?:sales|expenses|profit|cancellations|team)$/.test(k.name)) {
    const day = period(b.period, W.today), ranked = b.by === 'day' && /^(?:best|worst)$/.test(prev.focus);
    if ((!P || P === 'today') && THATDATE.test(s0) && (ranked || day && day.from === day.to)) {
      if (ranked && !prev.held?.day || k.name !== 'sales' && (b.seller || b.item || b.channel || b.category)) return less(r);
      return put({ ...a, period: ranked ? prev.held.day : b.period });
    }
    if (k.name === 'sales') {
      if (SALEDAY.test(b.period) && PREVWEEK.test(s0) && !has('compare') && (!P || /^(?:this|last)_week$/.test(P))) return put({ ...b, period: add(day.from, -7) }, prev.focus);
      if (b.by === 'item' && a.category && !a.by && !r.focus && !a.item && !a.compare && !has('sale', 'howmuch', 'ticket', 'units', 'avg') && NEWSECTION.test(s0)) {
        const { item, ...args } = b;
        return put({ ...args, category: a.category, period: P || b.period, ...(c.hours ? { hours: c.hours } : {}) }, prev.focus);
      }
      if (b.by === 'hour' && c.hours && (!a.by || a.by === 'hour') && !a.item && !a.category && !has('sale', 'best', 'worst', 'avg', 'ticket', 'compare', 'howmuch')) return put({ ...b, period: P || b.period, hours: c.hours }, prev.focus);
    }
  }
  if (k.name !== 'sales') return r;
  /* Un même jour de semaine est à 52 semaines, la même date à un an. */
  if (a.compare === 'last_year' && SALEDAY.test(a.period) && SAMEWEEKDAY.test(s0)) return put({ ...a, compare: add(period(a.period, W.today).from, -364) });
  if (!a.compare && c.ps.includes('last_year') && c.ps.includes(a.period) && /^(?:this_month|\d{4}-\d\d)$/.test(a.period) && LASTYEARW.test(s0) && !has('team', 'who') && (!a.by || a.by === 'seller')) {
    const { by, order, ...args } = a; return put({ ...args, compare: 'last_year' }, 'compare');
  }
  const both = r.focus === 'two_days' && r.about?.includes(6) && r.about.includes(0);
  if ((both || CHECKWEEK.test(s0)) && DAYGROUPS.test(s0) && !a.item && !a.category && !has('ticket', 'avg', 'team')) {
    const p = c.ps.find((x) => /^\d{4}-\d\d$/.test(x)) || (both && a.period);
    return p ? put({ period: p, by: 'weekday', ...(c.hours ? { hours: c.hours } : {}) }, 'week_parts') : less(r);
  }
  if (both && HOURTEXT.test(s0) && has('ticket', 'best')) {
    const p = c.ps.find((x) => /^\d{4}-\d\d(?:$|-\d\d\.\.)/.test(x)) || a.period;
    if (p && period(p + ':weekends', W.today)) return put({ ...a, period: p + ':weekends', by: 'hour' }, 'hour_tickets');
  }
  if (a.by === 'hour' && HOURGRID.test(s0) && !has('best', 'worst', 'avg') && (!r.focus || r.focus === 'hour')) {
    if (a.item || a.category || a.size) return less(r);
    return put(a, has('ticket') ? 'hour_rows' : 'hour_amounts');
  }
  return r;
}
