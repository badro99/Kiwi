/* A booking edited on the dashboard keeps the phone typed in its form, and a second edit shows it again.
 * 18 Dec 2026: a relabelled column renamed the field the form reads, and every save would have dropped the number. */
import assert from 'node:assert/strict';
import { harness } from './surface-matrix-lib.mjs';
import { openStore, openNav, dataPages } from './page-template-lib.mjs';

const h = await harness('reservation-phone-save');
const { ctx, page } = await openStore(h, 'spa', { size: 'wide', locale: 'fr', theme: 'light' });
const digits = (v) => String(v || '').replace(/\D/g, '');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
try {
  await (await dataPages()).reservations.prepare(page);
  await openNav(page, 'reservations');
  const id = await page.evaluate(() => window.KiwiReservations.get().bookings.find((b) => !b.customer.phone).id);
  const edit = async () => { await page.click(`[data-kr-edit="${id}"]`); await page.waitForSelector('form input[name="phone"]', { visible: true }); await wait(400); };
  await edit();
  await page.type('form input[name="phone"]', '0612345678');
  await page.evaluate(() => document.querySelector('form input[name="phone"]').form.requestSubmit());
  await wait(900);
  const saved = await page.evaluate((x) => window.KiwiReservations.get().bookings.find((b) => b.id === x).customer, id);
  assert.match(digits(saved.phone), /612345678$/, 'the phone typed in the form is saved');
  assert.equal(saved.email, 'client@example.com', 'the e-mail is kept');
  await edit();
  assert.match(digits(await page.$eval('form input[name="phone"]', (e) => e.value)), /612345678$/, 'a second edit shows it again');
  console.log('✓ reservation-phone-save: the phone typed on a booking is saved and shown again');
} finally { await ctx.close().catch(() => {}); await h.close(); }
