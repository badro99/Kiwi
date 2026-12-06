#!/usr/bin/env node
/* App employé · un pointage refusé, un pointage incertain et un rechargement,
 * contre le VRAI serveur (r22, employee#B1).
 *
 * employee-live-test.mjs gardait ces chemins en lisant le code de
 * kiwi-serveur.html (« prepareAttendanceGate('clock-out') », la chaîne
 * « attendance-code-invalid », une regex sur openEmployeeSession, l'absence de
 * « location.replace('/dashboard?employee=1') »). Ici, la vraie page sur un
 * téléphone, les vraies routes (functions/api/employee.js, team/live.js sur
 * SQLite, tools/serveur-live-harness.mjs), un code de pointage tiré par la
 * vraie caisse, aucun code saisi en clair dans un message :
 *  1 · rechargement : un service ouvert au serveur revient tel quel, sans
 *      nouvelle arrivée envoyée ;
 *  2 · refusé : un code faux au départ, le serveur répond 403
 *      attendance-code-invalid, le pavé dit « code invalide », le service reste
 *      ouvert au serveur, rien n'attend sur le téléphone, et après un
 *      rechargement aucun départ n'est renvoyé ;
 *  3 · incertain : le bon code sans réseau, le départ est gardé sur le
 *      téléphone ; le réseau revient, la page est rechargée : le départ part une
 *      fois, avec la même identité, le serveur ferme le service une fois, et un
 *      second rechargement ne renvoie rien ;
 *  4 · session retirée par le gérant : le portail reste sur son écran de
 *      connexion, il ne rebondit pas vers le tableau de bord. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';
import * as employeeApi from '../functions/api/employee.js';
import * as teamLiveApi from '../functions/api/team/live.js';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const handlers = { 'POST /api/employee': employeeApi.onRequestPost };
const h = await harness({ handlers });
const S = suite('employee-punch-real-route', { browser: h.browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const CLOCK = '.k-team-clock k-pin-pad';
const active = (page) => page.evaluate(() => (document.querySelector('.screen.is-active') || {}).id || '');
const T = (page, k) => page.evaluate((key) => String(KiwiStrings.t(key, {})).replace(/[⁦-⁩]/g, ''), k);
async function key(page, d) {
  const el = await page.evaluateHandle((s, x) => document.querySelector(s).shadowRoot.querySelector('[data-key="' + x + '"]'), CLOCK, d);
  const box = await el.asElement().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function type(page, code) { for (const d of code) { await key(page, d); await h.sleep(30); } }
/* Ce que le serveur tient pour Salma. */
const openShift = () => {
  const row = h.sql.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='attendance'").get(h.merchant);
  return (JSON.parse(row.data).entries || []).filter((e) => (e.memberId === 'w1' || e.staffId === 'w1') && !Number(e.outTs)).length;
};
const punches = (action, from = 0) => h.calls.slice(from).filter((c) => c.method === 'POST' && c.path === '/api/employee' && JSON.parse(c.sent || '{}').action === action);
/* La caisse tire le code du jour par la vraie route. */
async function tillCode() {
  const request = new Request('https://kiwi-os.com/api/team/live', { method: 'POST', headers: { Cookie: h.tillCookie, Origin: 'https://kiwi-os.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: h.merchant, action: 'generate-attendance-code' }) });
  const res = await teamLiveApi.onRequestPost({ request, env: h.env, waitUntil() {} });
  const body = await res.json();
  assert.ok(res.status === 200 && /^\d{6}$/.test(body.code || ''), 'the till drew an attendance code (' + res.status + ')');
  return body.code;
}
async function startClockOut(page) {
  await page.evaluate(() => document.querySelector('#profil-clockout').click());
  await page.waitForFunction(() => { const v = document.getElementById('kg-shiftcard'); return v && v.classList.contains('is-open'); }, { timeout: 8000 });
  await page.evaluate(() => document.getElementById('kg-sc-clockout').click());
  await page.waitForSelector(CLOCK, { timeout: 8000 });
  await page.waitForFunction(() => (document.querySelector('.screen.is-active') || {}).id === 'screen-clockin', { timeout: 8000 });
}
async function reload(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.KiwiEmployeeLive && ['screen-main', 'screen-pin', 'screen-clockin'].includes((document.querySelector('.screen.is-active') || {}).id), { timeout: 30000 });
  await h.sleep(1500);
}

try {
  await S.run('rechargement et départ refusé : le serveur décide, le téléphone ne rejoue rien', async (t) => {
    const before = h.calls.length;
    // coverage: surface=employee locale=fr viewport=phone
    const page = await h.openWaiter(t);
    check(await active(page) === 'screen-main' && openShift() === 1, 'le service ouvert au serveur revient sur le téléphone');
    check(punches('clock-in', before).length === 0, 'aucune arrivée n’est envoyée pour le retrouver');
    await reload(page);
    check(await active(page) === 'screen-main' && punches('clock-in', before).length === 0, 'après un rechargement, même service, toujours aucune arrivée envoyée');

    t.step('un code faux au départ');
    const code = await tillCode();
    const wrong = code.slice(0, 5) + String((Number(code[5]) + 1) % 10);
    await startClockOut(page);
    const mark = h.calls.length;
    await type(page, wrong);
    await page.waitForFunction((s, w) => { const x = document.querySelector(s); return x && x.shadowRoot.querySelector('.pol').textContent === w; }, { timeout: 8000 }, CLOCK, await T(page, 'clock.invalid'));
    const sent = punches('clock-out', mark);
    check(sent.length === 1 && sent[0].status === 403 && /attendance-code-invalid/.test(sent[0].body), 'le serveur refuse le départ (403 attendance-code-invalid) et le pavé dit « code invalide »');
    check(openShift() === 1, 'le service reste ouvert au serveur');
    check(await page.evaluate(() => window.KiwiEmployeeLive.pendingPunches()) === 0, 'rien n’attend sur le téléphone : un refus n’est pas gardé pour plus tard');
    const afterRefusal = h.calls.length;
    await reload(page);
    await page.evaluate(() => window.KiwiEmployeeLive.flushPunches());
    await h.sleep(800);
    check(punches('clock-out', afterRefusal).length === 0, 'après un rechargement, le départ refusé n’est jamais renvoyé');
    check(await active(page) === 'screen-main' && openShift() === 1, 'et le service est toujours là');
  });

  await S.run('départ sans réseau : gardé, envoyé une fois au retour, jamais deux', async (t) => {
    const page = await h.openWaiter(t);
    const code = await tillCode();
    await startClockOut(page);
    t.step('le réseau tombe au moment du départ');
    const restore = h.drop((key) => key === 'POST /api/employee');
    const mark = h.calls.length;
    await type(page, code);
    await page.waitForFunction(() => window.KiwiEmployeeLive.pendingPunches() === 1, { timeout: 10000 });
    const lost = punches('clock-out', mark);
    check(lost.length >= 1 && lost.every((c) => c.status === 0), 'le départ n’a pas atteint le serveur');
    check(openShift() === 1, 'le serveur tient toujours le service ouvert');
    const opId = JSON.parse(lost[0].sent).opId;

    t.step('le réseau revient, l’app est rouverte');
    restore();
    const back = h.calls.length;
    await reload(page);
    await h.until(() => openShift() === 0, 'le serveur ferme le service', 15000);
    const ok = punches('clock-out', back).filter((c) => c.status === 200);
    check(ok.length === 1 && JSON.parse(ok[0].sent).opId === opId, 'le départ gardé part une fois, avec la même identité');
    check(await page.evaluate(() => window.KiwiEmployeeLive.pendingPunches()) === 0, 'plus rien n’attend sur le téléphone');
    const settled = h.calls.length;
    await reload(page);
    await page.evaluate(() => window.KiwiEmployeeLive.flushPunches());
    await h.sleep(800);
    check(punches('clock-out', settled).length === 0 && openShift() === 0, 'un second rechargement ne renvoie rien');
  });

  await S.run('accès retiré par le gérant : le portail reste sur la connexion', async (t) => {
    const team = h.sql.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='team'").get(h.merchant);
    const doc = JSON.parse(team.data);
    doc.members[0].authVersion = 1;
    h.sql.prepare("UPDATE store_docs SET data=?, rev=rev+1 WHERE merchant=? AND feature='team'").run(JSON.stringify(doc), h.merchant);
    const mark = h.calls.length;
    const page = await h.openWaiter(t, { firstTable: '', until: 'screen-pin' });
    await h.sleep(2500);
    const refused = h.calls.slice(mark).filter((c) => c.method === 'GET' && c.path === '/api/employee');
    check(refused.length >= 1 && refused.every((c) => c.status === 401), 'le serveur refuse la session retirée (401)');
    check(new URL(page.url()).pathname === '/kiwi-serveur.html' && await active(page) === 'screen-pin', 'le portail reste sur son écran de connexion, sans rebondir vers le tableau de bord');
    check(await page.evaluate(() => !!document.querySelector('.k-team-signin')), 'et propose de se reconnecter');
  });
} finally {
  await h.close();
}
console.log(`✓ employee-punch-real-route · ${checks} checks`);
await S.finish();
