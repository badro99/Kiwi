#!/usr/bin/env node
/* A raise from a chosen month, by real clicks (25 Dec 2026).
 *
 *   node tools/salary-history-browser-test.mjs [--shots <dir>]
 *
 * The real dashboard against the real server code (salary-history-browser-lib.mjs), on a made-up shop where the day
 * is 20 October 2026. What the owner was promised, read on the screen AND in what the server kept:
 *   · a new salary asks from which month, this one suggested; the months before keep the old one;
 *   · « Depuis le début » corrects a typing mistake everywhere; the first salary asks nothing and counts for all;
 *   · an hour typed in the grid moves the line, the total and the figures with that month's pay.
 * Somebody who leaves: team-leaving-browser-test. The rule itself, the server and the devices that share a team:
 * salary-history-test, team-former-test and team-former-sync-test. */
import { FORM, FROM, TEAM, arg, due, dueOver, edit, from, has, lastDay, line, pay, pickMonth, plain, press, same, save, seen, settled, shot, start, team, type } from './salary-history-browser-lib.mjs';
import { sleep } from './surface-matrix-lib.mjs';

const S = await start('salary-history');

await S.run('a raise · from which month, and the months before', async (t) => {
  // coverage: surface=dashboard-payroll locale=fr viewport=desktop
  const s = await S.shop(TEAM()), page = await s.open(t);
  const sara = () => s.team().members.find((m) => m.id === 'sara');
  same(await dueOver(page, [0, 1, 2]), ['10 900', '11 100', '7 100'], 'before: October 10 900, September 11 100, August 7 100');

  t.step('the field appears with a changed salary only');
  await team(page); await edit(page, 'sara');
  same(await seen(page, FROM), false, 'nothing is asked while the pay is untouched');
  await type(page, FORM + ' [name="baseSalary"]', '5000');
  same(await from(page), { month: 'octobre 2026', says: 'Avant octobre 2026, la paie reste à 4 000 MAD / mois.' }, 'a new salary: this month is suggested, and the sentence says what stays');
  await shot(page, 'raise-suggested');
  await type(page, FORM + ' [name="baseSalary"]', '4000');
  same(await seen(page, FROM), false, 'back to the same salary: nothing to ask');
  await type(page, FORM + ' [name="baseSalary"]', '5000');
  await pickMonth(page, 'septembre 2026');
  await type(page, FORM + ' [name="baseSalary"]', '5200');
  same(await from(page), { month: 'septembre 2026', says: 'Avant septembre 2026, la paie reste à 4 000 MAD / mois.' }, 'a month chosen by hand stays when the amount is corrected');
  await save(page);
  same(await settled(() => sara().payHistory, (p) => !!p), [{ before: '2026-09', baseSalary: 4000, hourlyRate: 0, contractHours: 0 }], 'the server kept the old salary, with its month');
  same(await dueOver(page, [0, 1, 2]), ['12 100', '12 300', '7 100'], 'October and September follow the raise, August does not move');

  t.step('the profile says it');
  await team(page); await press(page, arg('kt-view-profile', 'sara'));
  const sheet = plain(await page.$eval('.kt-ed-modal, .kiwi-modal', (e) => e.innerText));
  has(sheet, 'À partir de septembre 2026', 'the profile says since when');
  has(sheet, 'Avant septembre 2026 4 000 MAD / mois', 'and what the pay was before');
  await page.keyboard.press('Escape'); await sleep(300);

  t.step('a typing mistake');
  await edit(page, 'sara');
  same((await from(page)).month, 'septembre 2026', 'the month of the last raise is shown');
  await pickMonth(page, 'Depuis le début');
  same((await from(page)).says, 'Pour corriger une erreur de saisie : tous les mois passés sont recalculés avec cette paie.', '« Depuis le début » says what it does');
  await save(page);
  same(await settled(() => (sara().payHistory || []).length, (n) => n === 0), 0, 'no old salary is kept any more');
  same(await dueOver(page, [2]), ['8 300'], 'August is recalculated with 5 200');

  t.step('a first salary');
  await team(page); await edit(page, 'nour');
  await type(page, FORM + ' [name="baseSalary"]', '2000');
  same(await page.$(FROM), null, 'a first salary asks for no month');
  await save(page);
  await settled(() => s.team().members.find((m) => m.id === 'nour').baseSalary, (v) => v === 2000);
  same(await dueOver(page, [2]), ['10 300'], 'and counts for every month');
});

await S.run('an hour typed · the line, the total and the figures follow that month’s pay', async (t) => {
  const people = TEAM();
  people.members[2] = { ...people.members[2], hourlyRate: 40, payHistory: [{ before: '2026-10', baseSalary: 0, hourlyRate: 25, contractHours: 0 }], lastDay: '2026-10-25' };
  const s = await S.shop(people), page = await s.open(t);
  const put = async (day, text) => { const sel = `[data-kt-hour][data-mid="lina"][data-day="${day}"]`; await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center', inline: 'center' }); e.focus(); e.select(); }); await page.keyboard.type(text); await sleep(200); return { ...(await line(page, 'lina')), due: await due(page), foot: plain(await page.$eval('table.kt-h-table tfoot .kt-h-foot-tot:last-child b', (e) => e.textContent)) }; };
  await pay(page);
  same(await put('2026-10-20', '10'), { tag: 'Dernier jour : 25 oct.', total: '162 h', pay: '6 480', closed: 6, due: '13 580', foot: '6 480' }, 'October: 162 h at 40, and the days after her last one are closed');
  await pay(page, 1);
  same(await put('2026-09-21', '4'), { tag: 'Dernier jour : 25 oct.', total: '164 h', pay: '4 100', closed: 0, due: '11 200', foot: '4 100' }, 'September: 164 h at 25, the pay of that month');
  same((await settled(() => s.team().hours.lina['2026-09-21'], (v) => v === 4)), 4, 'and the hour is saved');
  await page.evaluate(() => window.Kiwi.handlers['kt-quick-entry']()); await sleep(400);
  await page.evaluate(() => { for (const [sel, v] of [['[data-kt-qe-member]', 'lina'], ['[data-kt-qe-date]', '2026-10-20']]) { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }); await sleep(200);
  same(await page.$$eval('[data-kt-qe-day]', (l) => l.map((i) => i.disabled)), [false, false, false, false, false, false, false], 'quick entry: her last week is open to the end');
  await page.evaluate(() => { const e = document.querySelector('[data-kt-qe-date]'); e.value = '2026-10-27'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(200);
  same(await page.$$eval('[data-kt-qe-day]', (l) => l.map((i) => i.disabled)), [true, true, true, true, true, true, true], 'and the next one is closed');
  await page.keyboard.press('Escape'); await sleep(300);

  t.step('a week with the raise in the middle');
  await page.evaluate(() => window.Kiwi.handlers['nav-payroll']());
  await press(page, arg('kt-paytab', 'planning')); await press(page, arg('kt-period', 'week'));
  for (let i = 0; i < 3; i++) await press(page, arg('kt-period-nav', 'prev'));
  const shift = async (day) => {
    await press(page, `table.kt-h-table [data-action="kt-shift-edit"][data-mid="lina"][data-day="${day}"]`);
    await page.evaluate(() => { for (const [sel, v] of [['[data-sh-start]', '08:00'], ['[data-sh-end]', '16:00']]) { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    await press(page, '[data-sh-save]');
    return page.evaluate((day) => { const tr = document.querySelector(`table.kt-h-table [data-action="kt-shift-edit"][data-mid="lina"][data-day="${day}"]`).closest('tr'); return ['.kt-h-total b', '.kt-h-pay b'].map((c) => tr.querySelector(c).textContent.trim()).concat([...document.querySelectorAll('table.kt-h-table tfoot .kt-h-foot-tot b')].map((e) => e.textContent.trim())); }, day);
  };
  same(await shift('2026-09-30'), ['8 h', '200', '8 h', '200'], 'planning: 8 h in September cost 25 an hour');
  same(await shift('2026-10-02'), ['16 h', '520', '16 h', '520'], 'and 8 h more in October cost 40');
});

await S.end();
