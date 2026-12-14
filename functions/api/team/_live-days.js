import { businessDate as storeDate } from '../_business-day.js';

// Two calendar lookups per punch (store day and former civil day). Only the
// conversion is reusable. Keep exact instants, including across clock and
// zone-law changes. No merchant, employee, hours or document in these maps.
const calendars = new Map();
let size = 0;
export function businessDate(ts, cutoff, zone) {
  const key = zone + ':' + cutoff;
  let days = calendars.get(key);
  const known = days?.get(ts);
  if (known !== undefined) return known;
  const day = storeDate(ts, cutoff, zone);
  if (size >= 32768) {
    calendars.clear();
    days = undefined;
    size = 0;
  }
  if (!days) calendars.set(key, days = new Map());
  days.set(ts, day);
  size++;
  return day;
}
