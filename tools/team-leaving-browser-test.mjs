#!/usr/bin/env node
/* Somebody leaves the team, by real clicks (25 Dec 2026).
 *
 *   node tools/team-leaving-browser-test.mjs [--shots <dir>]
 *
 * The real dashboard against the real server code (salary-history-browser-lib.mjs), on a made-up shop where the day
 * is 20 October 2026. What the owner was promised, read on the screen AND in what the server kept:
 *   · « Supprimer » asks for the last day: today stops the code at once, a later day only once it has passed;
 *   · whoever left keeps their pay in the months they worked, and their statement still prints;
 *   · « Ajouté par erreur » erases everything, after a second question;
 *   · on a phone every window fits, with its buttons (the month of a raise too). */
import { ASK, FORM, FROM, TEAM, arg, dueOver, edit, from, gone, has, lastDay, line, names, pay, plain, press, read, same, setDay, settled, shot, start, team, type } from './salary-history-browser-lib.mjs';
import { sleep } from './surface-matrix-lib.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const S = await start('team-leaving');

await S.run('leaving today · the code stops, the pay stays, the statement prints', async (t) => {
  const s = await S.shop(TEAM()), page = await s.open(t);
  const everywhere = () => JSON.stringify(s.team());
  same(await s.opens('omar'), true, 'Omar’s code opens the till');
  await team(page); await press(page, arg('kt-delete-member', 'omar'));
  const ask = plain(await page.$eval(ASK, (e) => e.innerText));
  has(ask, 'Retirer Omar Test de l’équipe ?', 'the window asks');
  same(await page.$eval('[data-kt-last]', (e) => e.value), '2026-10-20', 'today is suggested');
  has(ask, 'Son code s’arrête tout de suite. Sa paie compte jusqu’au 20 octobre 2026 compris.', 'and says what happens');
  await lastDay(page, '2026-02-10'); await press(page, arg('kt-confirm-delete', 'omar'));
  same(await read(page, '[data-kt-last-err]'), 'Son premier jour est le 1er mars 2026. Choisissez ce jour, ou un jour après.', 'a day before their first one is refused, with the reason');
  await lastDay(page, '2026-10-20'); await shot(page, 'leaving-today'); await press(page, arg('kt-confirm-delete', 'omar')); await gone(page);
  same(await names(page), ['sara', 'lina', 'nour'], 'Omar is off the team list');
  const left = await settled(() => s.team().former, (f) => (f || []).length === 1);
  same([left[0].id, left[0].lastDay, left[0].baseSalary, 'pinCode' in left[0], 'password' in left[0]], ['omar', '2026-10-20', 3100, false, false], 'the server kept his last day and his pay, not his code');
  same(await s.opens('omar'), false, 'his code opens nothing any more');
  same(s.team().shifts.omar, undefined, 'his coming shift is off the planning');

  t.step('his pay, month by month');
  same(await dueOver(page, [0, 2]), ['9 800', '7 100'], 'October counts 20 days out of 31 for him, August all of it');
  await pay(page);
  same(await line(page, 'omar'), { tag: 'Dernier jour : 20 oct.', total: '152 h', pay: '·', closed: 11 }, 'his line stays, with the last day, and nothing can be typed after it');
  await page.$eval(arg('kt-delete-member', 'omar'), (e) => e.scrollIntoView({ block: 'center' })); await shot(page, 'leaving-pay-line');

  t.step('his last statement');
  await page.evaluate(() => window.Kiwi.handlers['payslip-pdf']());
  await page.waitForSelector('[data-pay-member]', { timeout: 8000 }); await sleep(500);
  same(await page.$$eval('[data-pay-member] option', (l) => l.map((o) => o.value)), ['*', 'sara', 'lina', 'nour', 'omar'], 'he is still offered for a statement');
  await page.evaluate(() => { const e = document.querySelector('[data-pay-member]'); e.value = 'omar'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  /* The preview prints in its own window; for a few ms around a print the browser drops every click, « Fermer » included. */
  await page.evaluate(() => document.addEventListener('load', (e) => { if (e.target.matches?.('[data-pay-preview]')) e.target.contentWindow.print = () => { window.printed = true; }; }, true));
  await page.click('[data-pay-print]');
  await page.waitForSelector('[data-pay-preview]', { timeout: 10000 });
  const slip = plain(await page.$eval('[data-pay-preview]', (f) => new DOMParser().parseFromString(f.srcdoc, 'text/html').body.textContent));
  has(slip, 'Omar Test', 'his statement is made'); has(slip, '2 000', 'for 20 days: 2 000 MAD');
  await page.waitForFunction(() => window.printed, { timeout: 8000 });
  await page.evaluate(() => document.querySelector('[data-pay-close]').click()); await sleep(300);

  t.step('a time sheet that still names him');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-import-')), sheet = path.join(dir, 'heures.csv');
  fs.writeFileSync(sheet, 'Employé;Date;Heures\nOmar Test;2026-10-15;5\nOmar Test;2026-10-25;8\n');
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.evaluate(() => window.Kiwi.handlers['kt-import-csv']())]);
  await chooser.accept([sheet]); await page.waitForSelector('[data-action="kt-import-csv-apply"]', { timeout: 8000 });
  has(plain(await page.$eval('.kiwi-modal:has([data-action="kt-import-csv-apply"])', (e) => e.innerText)), '1 saisie d’heures pour 1 membre, sur 1 jour. Les heures déjà saisies pour ces jours sont remplacées par celles du fichier. 1 ligne ignorée', 'the day he worked is read, the one after his last day is not');
  await press(page, '[data-action="kt-import-csv-apply"]'); await settled(() => s.team().hours.omar['2026-10-15'], (h) => h === 5); fs.rmSync(dir, { recursive: true, force: true });
  same([s.team().hours.omar['2026-10-25'] || 0, (await line(page, 'omar')).total], [0, '149 h'], 'and his line follows');

  t.step('a wrong last day, then a mistake');
  await press(page, arg('kt-delete-member', 'omar'));
  has(plain(await page.$eval(ASK, (e) => e.innerText)), 'Changer le dernier jour', 'the pencil on his line corrects it');
  await lastDay(page, '2026-10-10');
  same(await read(page, '[data-kt-last-lost]'), '69 h saisies après ce jour ne seront pas payées.', 'and warns about the hours typed after that day');
  await press(page, arg('kt-confirm-delete', 'omar')); await gone(page);
  await settled(() => s.team().former[0].lastDay, (d) => d === '2026-10-10');
  same(await dueOver(page, [0]), ['8 800'], 'October now counts 10 days');
  await press(page, arg('kt-delete-member', 'omar')); await press(page, arg('kt-erase-member', 'omar'));
  has(plain(await page.$eval('.kiwi-modal:has(.kt-lv)', (e) => e.innerText)), 'Sa fiche, sa paie et ses heures disparaissent de tous les mois. C’est définitif.', 'erasing asks a second time');
  await shot(page, 'erase'); await press(page, arg('kt-confirm-erase', 'omar')); await gone(page);
  await settled(everywhere, (d) => !/"lastDay"/.test(d));
  same([s.team().former.length, s.team().hours.omar, s.team().removed.some((r) => (r.id || r) === 'omar')], [0, undefined, true], 'nothing of him is left on the server, and he cannot come back from another device');
  same(await dueOver(page, [0, 2]), ['7 800', '4 000'], 'no month counts him any more');
});

await S.run('leaving later · works until that day, then the code stops by itself', async (t) => {
  const s = await S.shop(TEAM()), page = await s.open(t);
  const lina = () => s.team().members.find((m) => m.id === 'lina');
  await team(page); await press(page, arg('kt-delete-member', 'lina')); await lastDay(page, '2026-11-01');
  has(plain(await page.$eval(ASK, (e) => e.innerText)), 'Son code marche jusqu’à la fin du 1er novembre 2026, puis s’arrête.', 'a later day says the code goes on until then');
  await press(page, arg('kt-confirm-delete', 'lina')); await gone(page);
  same(await settled(() => lina().lastDay, (d) => !!d), '2026-11-01', 'the server knows the day');
  same([await names(page), await read(page, '[data-kt-lastday]')], [['sara', 'omar', 'lina', 'nour'], 'Dernier jour : 1er nov.'], 'she stays on the list, with her last day');
  await shot(page, 'leaving-later');
  await press(page, arg('kt-delete-member', 'lina')); await press(page, arg('kt-stay-member', 'lina')); await gone(page);
  same(await settled(() => lina().lastDay || '', (d) => !d), '', '« Annuler le départ » takes it back');
  await press(page, arg('kt-delete-member', 'lina')); await lastDay(page, '2026-10-31'); await press(page, arg('kt-confirm-delete', 'lina')); await gone(page);
  await settled(() => lina().lastDay, (d) => d === '2026-10-31');
  const opens = [await s.opens('lina')];
  for (const day of ['2026-10-31', '2026-11-01']) { setDay(day); opens.push(await s.opens('lina')); }
  same(opens, [true, true, false], 'her code opens the till today and on her last day, not the day after');
  const next = await s.open(t);
  await team(next);
  same(await names(next), ['sara', 'omar', 'nour'], 'that day she is off the list, with nothing to do');
  same(await dueOver(next, [0, 1]), ['7 100', '10 900'], 'November is without her, October keeps her pay');
});

await S.run('on a phone · every window fits, with its buttons', async (t) => {
  // coverage: surface=dashboard-equipe locale=fr viewport=phone
  const s = await S.shop(TEAM()), page = await s.open(t, { size: 'phone' });
  const fits = (sel, buttons) => page.evaluate((sel, buttons) => {
    const w = innerWidth, box = document.querySelector(sel).closest('.kiwi-modal') || document.querySelector(sel), r = box.getBoundingClientRect();
    const out = [document.documentElement.scrollWidth > w && 'the page scrolls sideways', (r.left < 0 || r.right > w + 1) && 'the window is cut', box.scrollWidth > box.clientWidth + 1 && 'the window scrolls sideways'];
    for (const b of buttons) { const e = [...document.querySelectorAll(b)].at(-1), q = e && e.getBoundingClientRect(); if (!q || q.height < 36 || q.left < 0 || q.right > w || q.bottom > innerHeight) out.push('out of reach: ' + b); }
    return out.filter(Boolean);
  }, sel, buttons);
  await team(page); await edit(page, 'sara'); await type(page, FORM + ' [name="baseSalary"]', '5000');
  await page.$eval(FROM, (e) => e.scrollIntoView({ block: 'center' })); await sleep(200); await shot(page, 'phone-raise');
  same(await fits(FROM, [FROM + ' .kiwi-select-trigger', FORM + ' [data-action="kt-submit-member"]']), [], 'the month and « Enregistrer »');
  await page.keyboard.press('Escape'); await sleep(300);
  await press(page, arg('kt-delete-member', 'omar')); await shot(page, 'phone-leaving');
  same(await fits('[data-kt-last]', ['[data-kt-last]', arg('kt-erase-member', 'omar'), arg('kt-confirm-delete', 'omar')]), [], 'the last day, « tout effacer » and « Retirer »');
  await press(page, arg('kt-confirm-delete', 'omar')); await gone(page);
  await page.evaluate(() => window.Kiwi.handlers['nav-payroll']()); await press(page, arg('kt-paytab', 'hours'));
  await page.$eval(arg('kt-delete-member', 'omar'), (e) => e.scrollIntoView({ block: 'center' })); await sleep(200); await shot(page, 'phone-pay-line');
  same(await fits('table.kt-h-table', [arg('kt-delete-member', 'omar')]), [], 'his line in the hours, with the pencil');
});

await S.end();
