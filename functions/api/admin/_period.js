// The period asked of the operator roster (GET /api/admin/clients?period=…).
// Same 5 h business day as the « today » column (api/_business-day.js), weeks start
// on Monday. A period that reaches today has no upper bound, exactly like
// « today », so it can never show less than the day it contains.
import { addBusinessDays, businessBoundary, businessDate } from '../_business-day.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const real = (d) => DAY.test(d || '') && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

/** → { id, from, to, start, end } (days included, epochs [start, end[), or null when unknown. */
export function rosterPeriod(params, now) {
  const key = params.get('period') || 'today';
  const today = businessDate(now);
  const month = today.slice(0, 8) + '01';
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;   // Monday = 0
  let id = key, from, to = today;
  if (key === 'today') from = today;
  else if (key === 'yesterday') from = to = addBusinessDays(today, -1);
  else if (key === 'week') from = addBusinessDays(today, -weekday);
  else if (key === 'month') from = month;
  else if (key === 'lastmonth') { to = addBusinessDays(month, -1); from = to.slice(0, 8) + '01'; }
  else if (key === 'year') from = today.slice(0, 5) + '01-01';
  else if (key === 'custom') {
    from = params.get('from'); to = params.get('to');
    if (!real(from) || !real(to) || from > to) return null;
    id = 'custom:' + from + ':' + to;
  } else return null;
  return { id, from, to, start: businessBoundary(from),
    end: to >= today ? Number.MAX_SAFE_INTEGER : businessBoundary(addBusinessDays(to, 1)) };
}
