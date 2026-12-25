#!/usr/bin/env node
/* Équipe › Planning › « Composer le planning » : la feuille de revue, dans un
 * vrai Chromium, avec le vrai module (assets/planning/optimiser.js) et le vrai
 * moteur (assets/planning-core.js). Notes Fable du 30 nov. 2026 (7,8/10) : la
 * feuille s'appliquait en bloc, sans heures, sans coût, sans retouche, sans
 * retour en arrière. Tenu ici :
 *   - les propositions se rangent par jour, avec heures et coût par ligne, par
 *     jour et au total ; le coût ne s'affiche qu'au propriétaire (comme la
 *     grille du planning), « sans taux horaire » quand il manque ;
 *   - « Tout cocher / Tout décocher », l'en-tête et « Ajouter » suivent ;
 *   - la couverture se recalcule sur ce qui est coché : manques restants nommés,
 *     conflit écrit sur la ligne (congé, horaire illisible) ;
 *   - une ligne change de personne ou d'horaire, heures et coût suivent ;
 *   - « Ajouter » ne pose que les lignes cochées, telles que retouchées, et
 *     « Annuler » les retire sans toucher une case retouchée depuis ;
 *   - en arabe sur téléphone, rien ne déborde. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const DAYS = ['2026-12-07', '2026-12-08', '2026-12-09'];
const page = (lang, role, need = 1) => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/planning-ui.css"><style>body{margin:0;padding:16px;background:var(--paper,#F7F5F0)}.kiwi-modal{max-width:720px;margin:0 auto}</style></head>
<body><script src="/assets/planning-core.js"></script><script>
  window.toasts = []; window.saves = 0; window.renders = 0;
  window.__kiwiTeamV2 = { shiftsByVenue: { k: {} } };
  window.PLANNING = { coverageRules: [{ id: 'r1', label: 'Salle', role: '', minimum: ${need}, start: '09:00', end: '17:00', weekdays: [] }],
    requests: [{ memberId: 'm3', type: 'leave', status: 'approved', startDate: '2026-12-08', endDate: '2026-12-08' }] };
  window.MEMBERS = [{ id: 'm1', name: 'Lina', hourlyRate: 50 }, { id: 'm2', name: 'Omar', hourlyRate: 40 }, { id: 'm3', name: 'Sara' }];
</script><script type="module">
  import '/assets/team/pay-rule.js';
  import { createOptimiser } from '/assets/planning/optimiser.js';
  const handlers = {};
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
  createOptimiser({ esc, handlers, jobName: (v) => (${JSON.stringify({ ar: { Salle: 'القاعة' } })}['${lang}'] || {})[v] || v, memberFullName: (m) => m.name, payAt: window.KiwiPayRule.payAt, payrollAccess: () => '${role === 'manager' ? 'planning' : 'full'}',
    modal: ({ title, body, foot }) => { const el = document.createElement('div'); el.className = 'kiwi-modal'; el.innerHTML = '<h2>' + title + '</h2><div class="kiwi-modal-body">' + body + '</div><div class="kiwi-modal-foot">' + foot + '</div>'; document.body.appendChild(el); return { el, close() { el.remove(); } }; },
    planningContext: () => ({ root: window.__kiwiTeamV2, venue: {}, key: 'k', members: window.MEMBERS, period: { days: ${JSON.stringify(DAYS)} }, planning: window.PLANNING, shifts: window.__kiwiTeamV2.shiftsByVenue.k }),
    planningCopy: () => ({}), planningHolidaysByDay: () => ({}), planningHoursKey: () => 'k',
    render: () => { window.renders++; }, saveCustomTeams: () => { window.saves++; },
    t: () => ({ cancel: ${JSON.stringify({ fr: 'Annuler', ar: 'إلغاء' })}['${lang}'] }), toast: (m, o) => window.toasts.push({ m, o }), trLang: () => '${lang}' });
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-action]'); if (a && !a.disabled) handlers[a.dataset.action](); });
  handlers['kt-plan-optimize']();
  window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = /^\/(fr|ar)-(owner|manager)(-two)?$/.exec(url.pathname);
  if (m) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(m[1], m[2], m[3] ? 2 : 1)); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('planning-optimiser-sheet', { browser });
async function open(t, route, viewport = { width: 1100, height: 900 }) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport(viewport);
  await p.goto(base + route, { waitUntil: 'load' });
  await p.waitForFunction(() => window.ready);
  return { p, errors };
}
const txt = (p, sel) => p.$eval(sel, (n) => n.textContent.replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim());
const rowOf = (p, day) => p.evaluate((d) => { const box = [...document.querySelectorAll('.kt-opt-day')].find((s) => s.querySelector('[data-kt-opt-day="' + d + '"]')); return Number(box.querySelector('[data-kt-opt-row]').getAttribute('data-kt-opt-row')); }, day);
const setField = (p, i, field, value) => p.evaluate((i, field, value) => { const el = document.querySelector('[data-kt-opt-row="' + i + '"] [data-kt-opt-' + field + ']'); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }, i, field, value);

await S.run('par jour, heures et coût ; le coût manquant se dit', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  const days = await p.$$eval('.kt-opt-dayhead b', (n) => n.map((x) => x.textContent));
  assert.equal(days.length, 3, 'one section per day');
  assert.match(days[0], /lun\.? 7 déc/); assert.match(days[2], /mer\.? 9 déc/);
  assert.equal(await txt(p, '[data-kt-opt-head]'), '3 services proposés');
  assert.equal(await txt(p, '[data-kt-opt-total]'), '24 h · 720 MAD · 1 sans taux horaire');
  assert.equal(await txt(p, '[data-kt-opt-day="2026-12-07"]'), '8 h · 400 MAD');
  assert.equal(await txt(p, '[data-kt-opt-day="2026-12-09"]'), '8 h · sans taux horaire');
  assert.equal(await txt(p, `[data-kt-opt-row="${await rowOf(p, '2026-12-08')}"] [data-kt-opt-fig]`), '8 h · 320 MAD');
  assert.match(await txt(p, '[data-kt-opt-gaps]'), /Toutes les règles de couverture sont tenues/);
  assert.deepEqual(errors, []);
});

await S.run('décocher, tout décocher, tout cocher : en-tête, manques et « Ajouter » suivent', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  const i = await rowOf(p, '2026-12-08');
  await p.click(`[data-kt-opt-row="${i}"] [data-kt-opt-pick]`);
  assert.equal(await txt(p, '[data-kt-opt-head]'), '2 services proposés');
  assert.equal(await p.$eval(`[data-kt-opt-row="${i}"]`, (n) => n.classList.contains('is-off')), true);
  const gaps = await txt(p, '[data-kt-opt-gaps]');
  assert.match(gaps, /1 manque de couverture avec cette sélection/); assert.match(gaps, /mar\.? 8 déc\.? · Salle · 0\/1/);
  assert.equal(await txt(p, '[data-kt-opt-total]'), '16 h · 400 MAD · 1 sans taux horaire');
  await p.click('[data-kt-opt-all="0"]');
  assert.equal(await txt(p, '[data-kt-opt-head]'), '0 service proposé');
  assert.equal(await p.$eval('[data-action="kt-plan-optimize-confirm"]', (b) => b.disabled + '|' + b.getAttribute('aria-disabled')), 'true|true');
  assert.equal(await p.$eval('[data-kt-opt-all="0"]', (b) => b.disabled), true, '« Tout décocher » rests once done');
  assert.equal(await p.$eval('[data-kt-opt-ask]', (n) => !n.hidden && !!n.closest('.kiwi-modal-foot')), true, 'nothing ticked: the footer says why the button is grey');
  assert.equal(await txt(p, '[data-kt-opt-ask]'), 'Rien de coché : cochez au moins une ligne pour l’ajouter.');
  assert.match(await txt(p, '[data-kt-opt-gaps]'), /3 manques de couverture/);
  await p.click('[data-kt-opt-all="1"]');
  assert.equal(await txt(p, '[data-kt-opt-head]'), '3 services proposés');
  assert.equal(await p.$eval('[data-action="kt-plan-optimize-confirm"]', (b) => b.disabled), false);
  assert.equal(await p.$$eval('[data-kt-opt-pick]:checked', (n) => n.length), 3);
  assert.equal(await p.$eval('[data-kt-opt-ask]', (n) => n.hidden), true, 'ticked again: the reason goes');
  assert.deepEqual(errors, []);
});

await S.run('une ligne change de personne ou d’horaire ; le conflit se lit sur la ligne', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  const d2 = await rowOf(p, '2026-12-08'), d1 = await rowOf(p, '2026-12-07');
  await setField(p, d2, 'who', 'm3');
  assert.equal(await txt(p, `[data-kt-opt-row="${d2}"] [data-kt-opt-warn]`), 'en congé approuvé', 'Sara is on leave that day');
  assert.equal(await txt(p, `[data-kt-opt-row="${d2}"] [data-kt-opt-fig]`), '8 h', 'no hourly rate: hours only');
  await setField(p, d2, 'who', 'm2');
  assert.equal(await p.$eval(`[data-kt-opt-row="${d2}"] [data-kt-opt-warn]`, (n) => n.hidden), true, 'back to Omar: the warning goes');
  await setField(p, d1, 'end', '13:00');
  assert.equal(await txt(p, `[data-kt-opt-row="${d1}"] [data-kt-opt-fig]`), '4 h · 200 MAD');
  assert.equal(await txt(p, '[data-kt-opt-day="2026-12-07"]'), '4 h · 200 MAD');
  assert.match(await txt(p, '[data-kt-opt-gaps]'), /1 manque de couverture/, '09:00–17:00 is no longer covered on Monday');
  await setField(p, d1, 'start', '');
  assert.equal(await txt(p, `[data-kt-opt-row="${d1}"] [data-kt-opt-warn]`), 'Indiquez un début et une fin');
  assert.equal(await p.$eval('[data-action="kt-plan-optimize-confirm"]', (b) => b.disabled), true, 'an unreadable time blocks « Ajouter »');
  assert.deepEqual(errors, []);
});

await S.run('« Ajouter » pose les lignes retouchées ; « Annuler » les retire, sauf une case retouchée depuis', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  await p.evaluate(() => { window.__kiwiTeamV2.shiftsByVenue.k.m2 = { '2026-12-01': { start: '10:00', end: '12:00' } }; });
  const d1 = await rowOf(p, '2026-12-07'), d2 = await rowOf(p, '2026-12-08');
  await setField(p, d1, 'end', '18:00');
  await p.click(`[data-kt-opt-row="${d2}"] [data-kt-opt-pick]`);
  await p.click('[data-action="kt-plan-optimize-confirm"]');
  let shifts = await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k);
  assert.deepEqual(shifts.m1['2026-12-07'], { start: '09:00', end: '18:00', generated: true }, 'the edited end time is what lands');
  assert.ok(!shifts.m2['2026-12-08'] && shifts.m2['2026-12-01'].start === '10:00', 'the unticked line is not written, the existing shift is untouched');
  assert.ok(shifts.m3['2026-12-09'], 'Wednesday lands');
  const toast = await p.evaluate(() => { const x = window.toasts.at(-1); return { m: x.m, label: x.o.action && x.o.action.label, duration: x.o.duration }; });
  assert.deepEqual(toast, { m: '2 services ajoutés au brouillon.', label: 'Annuler', duration: 10000 });
  assert.equal(await p.$('.kiwi-modal'), null, 'the sheet is closed');
  await p.evaluate(() => { window.__kiwiTeamV2.shiftsByVenue.k.m3['2026-12-09'] = { start: '12:00', end: '20:00' }; });
  await p.evaluate(() => window.toasts.at(-1).o.action.onClick());
  shifts = await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k);
  assert.ok(!shifts.m1['2026-12-07'], 'undo takes Monday back out');
  assert.deepEqual(shifts.m3['2026-12-09'], { start: '12:00', end: '20:00' }, 'a cell retouched since stays as retouched');
  assert.equal(shifts.m2['2026-12-01'].start, '10:00');
  assert.equal(await p.evaluate(() => window.toasts.at(-1).m), '1 service retiré.');
  assert.deepEqual(errors, []);
});

await S.run('gérant : heures sans coût', async (t) => {
  const { p, errors } = await open(t, '/fr-manager');
  const text = await txt(p, '.kiwi-modal');
  assert.doesNotMatch(text, /MAD|taux horaire/, 'no labour cost for a manager');
  assert.equal(await txt(p, '[data-kt-opt-total]'), '24 h');
  assert.deepEqual(errors, []);
});

await S.run('en arabe sur téléphone · libellés arabes, chiffres latins, rien ne déborde', async (t) => {
  const { p, errors } = await open(t, '/ar-owner', { width: 375, height: 812, isMobile: true, hasTouch: true });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the page sideways (' + over + ' px)');
  const text = await txt(p, '.kiwi-modal');
  assert.match(text, /تحديد الكل/); assert.match(text, /كل قواعد التغطية محترمة/); assert.ok(!/[٠-٩]/.test(text), 'Latin digits');
  assert.equal(await txt(p, '[data-kt-opt-head]'), '3 ورديات مقترحة', 'Arabic count agrees with 3');
  assert.match(await txt(p, '[data-kt-opt-day="2026-12-07"]'), /^8 س · 400 درهم$/, 'hours and dirhams in Arabic, not « h » and « MAD »');
  assert.doesNotMatch(text, /\bMAD\b|\d h\b/, 'no Latin unit left in the Arabic sheet');
  assert.equal(await p.$eval('[data-kt-opt-fig]', (n) => getComputedStyle(n).direction), 'rtl', 'Arabic units read right to left (a forced ltr showed « 4 درهم 180 · س »)');
  const fits = await p.$$eval('[data-kt-opt-row]', (rows) => rows.every((r) => { const b = r.getBoundingClientRect(); return b.left >= 0 && b.right <= 375; }));
  assert.ok(fits, 'every row fits the screen');
  assert.deepEqual(errors, []);
});

await S.run('un service déjà posé ce jour-là : la ligne le dit, « Ajouter » demande un second appui', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  await p.evaluate(() => { window.__kiwiTeamV2.shiftsByVenue.k.m1 = { '2026-12-08': { start: '10:00', end: '12:00' } }; });
  const d2 = await rowOf(p, '2026-12-08');
  await setField(p, d2, 'who', 'm1');
  assert.equal(await txt(p, `[data-kt-opt-row="${d2}"] [data-kt-opt-warn]`), 'remplace son service 10:00–12:00', 'Lina already works 10:00–12:00 that Tuesday');
  await p.click('[data-action="kt-plan-optimize-confirm"]');
  assert.ok(await p.$('.kiwi-modal'), 'first press: nothing is written, the sheet stays');
  assert.equal(await txt(p, '[data-action="kt-plan-optimize-confirm"]'), 'Ajouter quand même');
  assert.ok(await p.$eval('[data-kt-opt-ask]', (n) => !!n.closest('.kiwi-modal-foot')), 'the reason sits in the footer, beside « Ajouter quand même »');
  assert.match(await txt(p, '[data-kt-opt-ask]'), /^1 ligne à vérifier \(congé, jour fermé, service remplacé…\)\. Appuyez encore pour ajouter quand même\.$/);
  assert.deepEqual(await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k.m1['2026-12-08']), { start: '10:00', end: '12:00' }, 'the existing shift is still there');
  await setField(p, d2, 'end', '17:30');
  assert.equal(await txt(p, '[data-action="kt-plan-optimize-confirm"]'), 'Ajouter au brouillon', 'editing a line asks again');
  await p.click('[data-action="kt-plan-optimize-confirm"]'); await p.click('[data-action="kt-plan-optimize-confirm"]');
  assert.equal(await p.$('.kiwi-modal'), null, 'second press: added');
  assert.deepEqual(await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k.m1['2026-12-08']), { start: '09:00', end: '17:30', generated: true });
  assert.deepEqual(errors, []);
});

await S.run('congé approuvé : le second appui est demandé, puis la ligne est posée', async (t) => {
  const { p, errors } = await open(t, '/fr-owner');
  const d2 = await rowOf(p, '2026-12-08');
  await setField(p, d2, 'who', 'm3');
  await p.click('[data-action="kt-plan-optimize-confirm"]');
  assert.ok(await p.$('.kiwi-modal') && !(await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k.m3?.['2026-12-08'])), 'Sara on leave: nothing lands on the first press');
  await p.click('[data-action="kt-plan-optimize-confirm"]');
  assert.ok(await p.evaluate(() => window.__kiwiTeamV2.shiftsByVenue.k.m3['2026-12-08']), 'the owner insisted: it lands');
  assert.deepEqual(errors, []);
});

await S.run('la même personne deux fois le même jour bloque « Ajouter »', async (t) => {
  const { p, errors } = await open(t, '/fr-owner-two');
  const mon = await p.evaluate(() => [...document.querySelectorAll('.kt-opt-day')].find((x) => x.querySelector('[data-kt-opt-day="2026-12-07"]')).querySelectorAll('[data-kt-opt-row]').length);
  assert.equal(mon, 2, 'two people proposed on Monday');
  const [a, b] = await p.evaluate(() => [...[...document.querySelectorAll('.kt-opt-day')].find((x) => x.querySelector('[data-kt-opt-day="2026-12-07"]')).querySelectorAll('[data-kt-opt-row]')].map((r) => [r.getAttribute('data-kt-opt-row'), r.querySelector('[data-kt-opt-who]').value]));
  await setField(p, Number(b[0]), 'who', a[1]);
  assert.equal(await txt(p, `[data-kt-opt-row="${a[0]}"] [data-kt-opt-warn]`), 'deux fois ce jour-là');
  assert.equal(await txt(p, `[data-kt-opt-row="${b[0]}"] [data-kt-opt-warn]`), 'deux fois ce jour-là');
  assert.equal(await p.$eval('[data-action="kt-plan-optimize-confirm"]', (x) => x.disabled), true, 'blocked until one line changes');
  assert.equal(await p.$eval('[data-kt-opt-ask]', (n) => !n.hidden && !!n.closest('.kiwi-modal-foot')), true, 'the reason the button is grey shows beside it');
  assert.equal(await txt(p, '[data-kt-opt-ask]'), 'La même personne figure deux fois le même jour : changez ou décochez une des lignes signalées.');
  await p.click(`[data-kt-opt-row="${b[0]}"] [data-kt-opt-pick]`);
  assert.equal(await p.$eval('[data-action="kt-plan-optimize-confirm"]', (x) => x.disabled), false, 'unticking one of them unblocks');
  assert.equal(await p.$eval('[data-kt-opt-ask]', (n) => n.hidden), true, 'and the reason goes away');
  assert.deepEqual(errors, []);
});

await S.run('téléphone · la raison du second appui est à l\'écran, à côté du bouton', async (t) => {
  const { p, errors } = await open(t, '/fr-owner', { width: 390, height: 700 });
  const d2 = await rowOf(p, '2026-12-08');
  await setField(p, d2, 'who', 'm3');
  await p.click('[data-action="kt-plan-optimize-confirm"]');
  await p.$eval('[data-action="kt-plan-optimize-confirm"]', (b) => b.scrollIntoView({ block: 'end' }));
  const box = await p.$eval('[data-kt-opt-ask]', (n) => { const r = n.getBoundingClientRect(), b = document.querySelector('[data-action="kt-plan-optimize-confirm"]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight, gap: b.top - r.bottom, w: r.width }; });
  assert.ok(box.top >= 0 && box.bottom <= box.vh && box.gap >= 0 && box.gap < 40 && box.w > 200, 'wherever the button is on screen, the reason is on screen just above it: ' + JSON.stringify(box));
  assert.deepEqual(errors, []);
});

await S.run('arabe · un manque restant nomme le service en arabe', async (t) => {
  const { p, errors } = await open(t, '/ar-owner-two');
  const first = await p.$eval('[data-kt-opt-row]', (r) => r.getAttribute('data-kt-opt-row'));
  await p.click(`[data-kt-opt-row="${first}"] [data-kt-opt-pick]`);
  const gaps = await txt(p, '[data-kt-opt-gaps]');
  assert.match(gaps, /القاعة · 1\/2/, 'the department reads in Arabic: ' + gaps);
  assert.doesNotMatch(gaps, /Salle/);
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await S.finish();
