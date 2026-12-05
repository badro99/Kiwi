/* Service night · the server's clock, moved.
 *
 * Loaded with `node --import` into the local stack only. The night is played
 * at a chosen hour (by default just before the 05:00 business-day turn), so
 * the server must believe that hour as the pages do: Date, Date.now and the
 * HTTP Date header all move by KIWI_SIM_CLOCK_OFFSET_MS. SIGUSR2 moves the
 * clock forward by KIWI_SIM_CLOCK_JUMP_MS more (a « 31 minutes later » check
 * without waiting 31 minutes). Never loaded by anything that reaches prod. */
const Real = Date;
const realNow = Real.now.bind(Real);
let offset = Number(process.env.KIWI_SIM_CLOCK_OFFSET_MS) || 0;
const jump = Number(process.env.KIWI_SIM_CLOCK_JUMP_MS) || 31 * 60 * 1000;
function SimDate(...a) {
  if (!new.target) return new Real(realNow() + offset).toString();
  return a.length ? new Real(...a) : new Real(realNow() + offset);
}
SimDate.prototype = Real.prototype;
SimDate.now = () => realNow() + offset;
SimDate.parse = Real.parse;
SimDate.UTC = Real.UTC;
Object.setPrototypeOf(SimDate, Real);
globalThis.Date = SimDate;
process.on('SIGUSR2', () => { offset += jump; console.log('[clock] +' + Math.round(jump / 60000) + ' min'); });
