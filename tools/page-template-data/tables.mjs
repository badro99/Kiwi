import { twData } from '../page-template-tw-data.mjs';
/* The same nav id is the sheet kept by hand in four trades (assets/trade-workspaces.js), and the floor plan of a café. */
const sheets = twData(['fastfood', 'bakery', 'traiteur', 'foodtruck']);
const onPlan = (page) => page.evaluate(() => !!document.querySelector('[data-pds-body]'));
const inCafe = (page) => page.evaluate(() => { const v = window.KiwiVenue?.getCurrentVenueData?.() || {}; return (v.subtype || v.type) === 'cafe'; });
/* Plan de salle: the demo has no till, so it never shows the room in service. Invented:
 * eleven open tables (two bills waiting, one forgotten for five hours), bookings with
 * and without a table, today's takings per table, and two tables with the same number. */
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const phone = (page) => page.evaluate(() => matchMedia('(max-width: 640px)').matches);

export default {
  stores: ['cafe', ...sheets.stores],
  prepare: async (page) => {
    if (!(await inCafe(page))) return sheets.prepare(page);
    await page.evaluate(() => {
      const L = window.KiwiFloorLive, now = Date.now(), ago = (m) => now - m * 6e4;
      const open = (status, m, covers, mad, askBill) => ({ status, since: ago(m), covers, billCents: Math.round(mad * 100), askBill: !!askBill });
      const tables = {
        1: open('ka-yaklo', 26, 4, 318.5), 4: open('ka-yaklo', 12, 2, 96), 5: open('a-commander', 3, 6, 0),
        6: open('khlass', 64, 4, 0), 7: open('bgha-ykhlass', 88, 6, 1284.5, true), 9: open('ka-yaklo', 305, 8, 2460),
        t1: open('ka-yaklo', 41, 2, 74), t3: open('bgha-ykhlass', 52, 4, 412, true),
      };
      const stats = {};
      ['1', '2', '4', '5', '7', '9', 't1', 't3', 't6', 'b1'].forEach((n, i) => { stats[n] = { revenueCents: 18000 + i * 23450, turns: 1 + (i % 4), open: i % 2, avgMinutes: 38 + i * 4 }; });
      const room = { ok: true, live: true, stale: false, tables, stats, partial: {}, dayStart: 0, dayEnd: 0, tillSeen: now - 2e4, at: now, skew: 0 };
      L.watch = (fn) => { fn(room); return () => {}; };
      const book = (id, name, min, partySize, resourceId) => ({ id, customer: { name }, startAt: now + min * 6e4, endAt: now + (min + 90) * 6e4, partySize, status: 'confirmed', resourceId });
      const doc = { resources: [{ id: 'tpl-r12', kind: 'table', name: 'Table 12' }], bookings: [
        book('tpl-b1', 'Famille Benabdeljalil El Idrissi', 20, 4, 'tpl-r12'), book('tpl-b2', 'Nadia', 75, 2, ''), book('tpl-b3', 'Groupe du conservatoire', 120, 9, ''),
      ] };
      const R = window.KiwiReservations || (window.KiwiReservations = {});
      const was = R.get;
      R.get = () => (/pages\/tables/.test(new Error().stack || '') ? doc : was ? was.call(R) : null);
    });
  },
  steps: [
    /* Un serveur ouvert au téléphone, une table choisie ailleurs. */
    async (page) => {
      if (!(await onPlan(page))) return;
      if (await phone(page)) await page.click('[data-pdsp-srv]');
      else {
        await page.click('[data-pds-mode="layout"]'); await wait(400);
        const at = await page.evaluate(() => { const r = document.querySelectorAll('[data-pds-table]')[6]; r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
        await page.mouse.click(...at);
      }
      await wait(500);
    },
    /* La chaleur : le chiffre de chaque table. */
    async (page) => { if ((await onPlan(page)) && !(await phone(page))) { await page.click('[data-pds-heat="revenue"]').catch(() => {}); await wait(400); } },
  ],
};
