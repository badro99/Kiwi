#!/usr/bin/env node
/* A new commission rate from a chosen month, by real clicks (25 Dec 2026).
 *
 *   node tools/commission-history-browser-test.mjs [--shots <dir>]
 *
 * The same made-up shop as salary-history-browser-test: the real dashboard on the real server code, on 20 October 2026.
 * The rate is typed in two places, the member's form and Équipe › Commissions. Both ask from which month, both leave the
 * months before alone. The rule, the server, the seller's phone and the older apps: commission-history-test. */
import assert from 'node:assert/strict';
import { FORM, FROM, RATE, TEAM, arg, edit, from, has, pickMonth, plain, press, read, same, save, seen, settled, shot, start, team, type } from './salary-history-browser-lib.mjs';
import { sleep } from './surface-matrix-lib.mjs';

const S = await start('commission-history');
/* August 1 000, September 2 000, October 3 000 MAD sold by Sara; 500 by Omar in October. */
async function open(t, look) {
  const people = TEAM(); people.members[0].commissionRate = 5;
  const s = await S.shop(people), M = s.f.merchant;
  s.f.sql.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ sellerCommissions: true, sellerPicker: true }), M);
  const sold = (id, day, amount, who, name) => s.f.sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, seller_id, seller_name) VALUES (?,?,?,?,?,?,?,?)').run(id, M, amount, amount * 100, 'cash', Date.parse(day + 'T12:00:00Z'), who, name);
  sold('aug', '2026-08-11', 1000, 'sara', 'Sara Test'); sold('sep', '2026-09-11', 2000, 'sara', 'Sara Test'); sold('oct', '2026-10-12', 3000, 'sara', 'Sara Test'); sold('oct-2', '2026-10-13', 500, 'omar', 'Omar Test');
  const page = await s.open(t, look);
  /* The Commissions tab belongs to the 2027 dashboard kit, which no shop has yet. */
  await page.evaluate(() => document.documentElement.setAttribute('data-skin-2027', 'dashboard'));
  return { page, sara: () => s.team().members.find((m) => m.id === 'sara'), omar: () => s.team().members.find((m) => m.id === 'omar') };
}
const RATES = FORM + ' [name="commissionRate"]', IN_FORM = FORM + ' ' + RATE, ASKED = '.kt-lv ' + RATE;
const cell = (id) => `[data-kt-com-rate="${id}"]`;
async function commissions(page, back = 0) {
  await page.evaluate(() => { window.Kiwi.handlers['nav-equipe'](); window.Kiwi.handlers['kt-tab'](null, 'commissions'); });
  await press(page, arg('kt-period', 'month'));
  if (await page.$(arg('kt-period-nav', 'current'))) await press(page, arg('kt-period-nav', 'current'));
  for (let i = 0; i < back; i++) await press(page, arg('kt-period-nav', 'prev'));
  await page.waitForSelector('[data-kt-commissions="ok"]', { timeout: 10000 }); await sleep(200);
}
const members = async (page) => { await team(page); await page.evaluate(() => window.Kiwi.handlers['kt-tab'](null, 'profiles')); await sleep(300); };
const board = (page, id) => page.evaluate((id) => {
  const li = document.querySelector(`[data-kt-seller="m:${id}"]`), text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : null);
  return li && { rate: li.querySelector('input').value, note: text(li.querySelector('.kt-com-since')), due: text(li.querySelector('.kt-com-due span')) };
}, id);
const months = async (page, list) => { const out = []; for (const back of list) { await commissions(page, back); out.push((await board(page, 'sara')).due); } return out; };
async function put(page, id, text) { await type(page, cell(id), text); await page.keyboard.press('Tab'); await sleep(400); }

await S.run('the form · a new rate asks from which month, beside the salary’s own month', async (t) => {
  // coverage: surface=dashboard-equipe locale=fr viewport=desktop
  const { page, sara } = await open(t);
  same(await months(page, [0, 1, 2]), ['commission 150 MAD · 5 %', 'commission 100 MAD · 5 %', 'commission 50 MAD · 5 %'], 'before: 5 % in October, September and August');

  await members(page); await edit(page, 'sara');
  same(await seen(page, IN_FORM), false, 'nothing is asked while the rate is untouched');
  await type(page, RATES, '8');
  same([await from(page, IN_FORM), await seen(page, FROM)], [{ month: 'octobre 2026', says: 'Avant octobre 2026, la commission reste à 5 %.' }, false], 'a new rate: this month is suggested, the salary is not concerned');
  await shot(page, 'form-rate');
  await type(page, FORM + ' [name="baseSalary"]', '5000');
  await pickMonth(page, 'septembre 2026', IN_FORM);
  same([(await from(page, IN_FORM)).month, (await from(page)).month], ['septembre 2026', 'octobre 2026'], 'the salary and the rate each have their month');
  await shot(page, 'form-both');
  await save(page);
  await settled(() => sara().rateHistory, (v) => !!v);
  same([sara().commissionRate, sara().rateHistory, sara().payHistory], [8, [{ before: '2026-09', commissionRate: 5 }, { commissionRate: 8 }], [{ before: '2026-10', baseSalary: 4000, hourlyRate: 0, contractHours: 0 }]], 'the server kept both pasts, each with its month');
  same(await months(page, [0, 1, 2]), ['commission 240 MAD · 8 %', 'commission 160 MAD · 8 %', 'commission 50 MAD · 5 %'], 'October and September follow the new rate, August does not move');

  t.step('the profile says it');
  await members(page); await press(page, arg('kt-view-profile', 'sara'));
  const sheet = plain(await page.$eval('.kt-ed-modal, .kiwi-modal', (e) => e.innerText));
  has(sheet, 'Commission sur ses ventes 8 % des ventes Commission à partir de septembre 2026 Commission avant septembre 2026 5 %', 'since when, and the rate before');
  has(sheet, 'À partir de octobre 2026 Avant octobre 2026 4 000 MAD / mois Commission', 'the salary’s month stays under the salary');
  await shot(page, 'profile'); await page.keyboard.press('Escape'); await sleep(300);
});

await S.run('Équipe › Commissions · the rate typed in the row asks the same question', async (t) => {
  const { page, sara, omar } = await open(t);
  await commissions(page, 1);
  await put(page, 'sara', '10');
  same(await read(page, '.kiwi-modal h3'), 'Commission de Sara Test : 10 %', 'a window names the person and the new rate');
  same(await from(page, ASKED), { month: 'octobre 2026', says: 'Avant octobre 2026, la commission reste à 5 %.' }, 'this month is suggested');
  await shot(page, 'ask-rate');
  await press(page, '.kiwi-modal [data-dismiss]'); await sleep(400);
  same([(await board(page, 'sara')).rate, sara().commissionRate], ['5', 5], '« Annuler »: the row shows the old rate again, nothing is saved');

  await put(page, 'sara', '10'); await press(page, '[data-kt-rate-save]'); await sleep(300);
  await settled(() => sara().commissionRate, (v) => v === 10);
  same([sara().rateHistory, await board(page, 'sara')], [[{ before: '2026-10', commissionRate: 5 }, { commissionRate: 10 }], { rate: '10', note: 'dès oct. 2026', due: 'commission 100 MAD · 5 %' }], 'September still counts 5 %, and the box says since when 10 % applies');
  await shot(page, 'board-past-month');
  await commissions(page);
  same(await board(page, 'sara'), { rate: '10', note: null, due: 'commission 300 MAD · 10 %' }, 'October counts 10 %');

  t.step('a typing mistake, and a first rate');
  await put(page, 'sara', '6'); await pickMonth(page, 'Depuis le début', ASKED);
  same((await from(page, ASKED)).says, 'Pour corriger une erreur de saisie : la commission de tous les mois passés est recalculée avec ce taux.', '« Depuis le début » says what it does');
  await press(page, '[data-kt-rate-save]'); await settled(() => sara().commissionRate, (v) => v === 6);
  same([sara().rateHistory, await months(page, [2])], [[{ commissionRate: 6 }], ['commission 60 MAD · 6 %']], 'August is recalculated');
  await commissions(page); await put(page, 'omar', '4');
  same(await page.$('[data-kt-rate-save]'), null, 'a first rate asks for no month');
  await settled(() => omar().commissionRate, (v) => v === 4);
  same((await board(page, 'omar')).due, 'commission 20 MAD · 4 %', 'and counts at once');

  t.step('no commission any more, from this month');
  await put(page, 'sara', '');
  same(await read(page, '.kiwi-modal h3'), 'Commission de Sara Test : 0 %', 'an emptied box asks too');
  await press(page, '[data-kt-rate-save]'); await settled(() => sara().commissionRate, (v) => v === 0);
  same(await months(page, [1]), ['commission 120 MAD · 6 %'], 'what was sold in September is still owed');
});

for (const [lang, size] of [['ar', 'phone'], ['en', 'phone']]) await S.run(`the window · ${lang}, on a phone`, async (t) => {
  const { page } = await open(t, { size, lang });
  await commissions(page, 1); await put(page, 'sara', '7.5');
  const w = await page.evaluate(() => { const m = document.querySelector('.kiwi-modal').getBoundingClientRect(), b = document.querySelector('[data-kt-rate-save]').getBoundingClientRect(), s = document.querySelector('.kt-lv .kiwi-select-trigger').getBoundingClientRect(); return { inside: m.left >= 0 && m.right <= innerWidth && b.bottom <= innerHeight, wide: document.documentElement.scrollWidth <= innerWidth, tap: Math.min(b.height, s.height) >= 40 }; });
  await shot(page, 'ask-rate-' + lang);
  assert.deepEqual(w, { inside: true, wide: true, tap: true }); console.log('  ✓ the window fits, with buttons a thumb can press');
  await press(page, '[data-kt-rate-save]'); await sleep(500); await shot(page, 'board-' + lang);
});

await S.end();
