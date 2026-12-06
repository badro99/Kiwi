// The hotel till (assets/pos-hotel.js) and its sale recorder (assets/pos-sale.js)
// in an isolated VM; only DOM, storage, clock and external services are faked.
// Shared by hotel-pos-billing-safety-test and hotel-economat-ui-test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/pos-hotel.js', import.meta.url), 'utf8');
const recorderSource = fs.readFileSync(new URL('../assets/pos-sale.js', import.meta.url), 'utf8');
const seam = `
  window.audit = { mkStay, stayTotals, staySaleLines, factureHTML, openCheckout,
    renderFolioDetail, openChargeSheet, STAYS, ROOMS, DEPARTURES, state,
    flushRoomCharges, roomChargeRows,
    setRoot: (el) => { root = el; state.view = 'test'; },
    sequence: () => factureSeq };
`;
assert(source.trimEnd().endsWith('})();'), 'module closure is available for a test-only seam');
const instrumented = source.replace(/\}\)\(\);\s*$/, seam + '})();');
export const copy = (value) => JSON.parse(JSON.stringify(value));
// A real hotel whose rate the till has not read charges no taxe de séjour: 2 nights × 500 MAD = 1 000 MAD (the hotel's rate is held in hotel-tourist-tax-test).
export function boot({ real = true, record, fetchImpl } = {}) {
  const nodes = new Map(), messages = [], calls = [], timers = [], saved = [];
  let spec;
  function node(key) {
    if (nodes.has(key)) return nodes.get(key);
    const classes = new Set();
    const el = {
      innerHTML: '', textContent: '', value: '', dataset: {}, style: {},
      classList: {
        add: (v) => classes.add(v), remove: (v) => classes.delete(v),
        contains: (v) => classes.has(v), toggle: () => {},
      },
      querySelector: node,
      querySelectorAll(selector) {
        if (selector !== '[data-ht-pm]') return [];
        return [...this.innerHTML.matchAll(/data-ht-pm="([^"]+)"/g)].map((m) => {
          const button = node('pay:' + m[1]);
          button.dataset.htPm = m[1];
          return button;
        });
      },
      closest: () => node('#ht-checkout-veil'),
      appendChild: (child) => messages.push(child.textContent), remove() {},
    };
    nodes.set(key, el);
    return el;
  }
  const storage = new Map();
  const window = {
    KiwiEnv: { isReal: () => real },
    KiwiPlatform: { isPaired: () => real, pairedVenue: () => real ? { merchant: 'synthetic-hotel', name: 'Test Hotel' } : null },
    KiwiPosDispatch: { register() {} },
    KiwiVerticalState: { open: (_name, value) => {
      spec = value;
      return { save: () => saved.push(copy(spec.snapshot())) };
    } },
    KiwiPosSale: { record: (...args) => { calls.push(copy(args)); return record(...args); } },
    KiwiHardware: { authorizeCard: async () => ({ approved: true }) },
    KiwiCaisseContext: { current: () => ({ merchant: 'synthetic-hotel', terminalId: 'terminal-test', cashierId: 'staff-test', shiftId: 'shift-test' }) },
    addEventListener() {},
  };
  const context = {
    window, document: { querySelector: node, querySelectorAll: () => [], createElement: () => node('created:' + nodes.size) },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    navigator: { onLine: true },
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; },
    clearTimeout() {}, console, Date, Intl,
    fetch: fetchImpl || (() => { throw new Error('Network forbidden in billing safety test'); }),
  };
  // Default success cases run the actual recorder as well as the actual hotel module.
  if (!record) {
    vm.runInNewContext(recorderSource, context, { filename: 'assets/pos-sale.js' });
    const actualRecord = window.KiwiPosSale.record;
    window.KiwiPosSale.record = (...args) => { calls.push(copy(args)); return actualRecord(...args); };
  }
  vm.runInNewContext(instrumented, context, { filename: 'assets/pos-hotel.js' });
  const api = window.audit;
  api.ROOMS[101] = { n: 101, type: 'test', name: 'Test room', rate: 500, status: 'depart' };
  const stay = api.mkStay(101, { guest: 'Synthetic guest', src: 'booking', pax: 1, nights: 2, day: 1 });
  api.DEPARTURES.push({ room: 101, done: false });
  api.setRoot(node('root'));
  return { api, stay, window, node, messages, calls, saved, spec, storage,
    async timer(delay) {
      const index = timers.findIndex((t) => t.delay === delay);
      assert(index >= 0, `timer ${delay} was scheduled`);
      await timers.splice(index, 1)[0].fn();
      await Promise.resolve();
    },
    checkout(method) {
      api.openCheckout(101);
      assert.equal(typeof node('pay:' + method).onclick, 'function');
      node('pay:' + method).onclick();
      if (method === 'especes') node('#ht-cash-ok').onclick();
    },
  };
}
