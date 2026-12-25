/* A pretend shop for salary-history-browser-test.mjs and team-leaving-browser-test.mjs: the real dashboard in a real browser, talking to the real
 * /api/store, /api/config, /api/team/live, /api/pay-statements and /api/pin/verify on a database built from schema.sql. The day is fixed on both sides
 * and can be moved between two visits. Codes are made up for the run and never shown. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomInt } from 'node:crypto';
import { harness, realPage, root, sleep } from './surface-matrix-lib.mjs';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as storeApi from '../functions/api/store.js';
import * as liveApi from '../functions/api/team/live.js';
import * as pinApi from '../functions/api/pin/verify.js';
import * as slipApi from '../functions/api/pay-statements.js';
import * as commissionApi from '../functions/api/commissions.js';
import * as configApi from '../functions/api/config.js';

const RealDate = Date;
let shift = 0;
/* 15 h ce jour-là, pour ce processus (le serveur) et pour les pages ouvertes ensuite. */
export function setDay(day) { shift = RealDate.parse(day + 'T15:00:00') - RealDate.now(); }
globalThis.Date = class Date extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } };

const used = new Set();
const code = () => { let c; do { c = String(randomInt(1000, 10000)); } while (used.has(c) || /^(\d)\1{3}$/.test(c) || c === '0505' || c === '0909'); used.add(c); return c; };

export async function shop(h, day, people) {
  setDay(day);
  const f = await fixture(root), M = f.merchant, OWNER = code();
  f.sql.prepare("UPDATE merchant_config SET timezone = 'UTC', business_cutoff = 5, plan = 'pro' WHERE merchant = ?").run(M);
  const secret = f.env.AUTH_SECRET;
  const cookie = `${SESS_COOKIE}=${await makeSession('money-owner', secret)}`, till = `${TILL_COOKIE}=${await tillToken(secret, M)}`;
  const codes = Object.fromEntries(people.members.map((m) => [m.id, code()]));
  const call = async (handler, method, url, body, who = cookie) => {
    const res = await handler({ env: f.env, waitUntil() {}, request: new Request('https://kiwi.test' + url, { method, headers: { 'content-type': 'application/json', Cookie: who, 'CF-Connecting-IP': '10.4.0.' + (who === till ? 2 : 1) }, ...(method === 'POST' ? { body } : {}) }) });
    return { status: res.status, body: res.status === 204 ? null : await res.json().catch(() => ({})) };
  };
  const members = people.members.map((m) => ({ lastName: 'Test', email: m.id + '@example.test', function: 'Vendeur', department: 'Vente', contract: 'CDI', languages: [], venueSlug: M, ...m, pinCode: codes[m.id], password: codes[m.id] }));
  const first = await call(storeApi.onRequestPost, 'POST', '/api/store', JSON.stringify({ merchant: M, feature: 'team', baseRev: 0, data: { members, removed: [], hours: people.hours || {}, shifts: people.shifts || {}, planning: {}, locks: {} } }));
  if (first.status !== 200) throw new Error('the pretend shop was refused: ' + JSON.stringify(first.body).slice(0, 300));

  const team = () => JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(M).data);
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'TEST KIWI', business: 'Boutique Test', type: 'boutique', stores: [{ merchant: M, name: 'Boutique Test', type: 'boutique' }] },
    /* Le vrai réglage, avec un propriétaire au clavier : c'est par lui que la page publie les codes de l'équipe. */
    'GET /api/config': async (req) => { const u = new URL(req.url()), r = await call(configApi.onRequestGet, 'GET', u.pathname + u.search); return { status: r.status, body: { ...r.body, pins: [{ name: 'TEST KIWI', role: 'owner' }] } }; },
    'POST /api/config': (req) => call(configApi.onRequestPost, 'POST', '/api/config', req.postData()),
    'POST /api/pin/verify': (req) => ({ status: JSON.parse(req.postData()).pin === OWNER ? 200 : 401, body: { ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' }, merchant: M } }),
  };
  for (const [name, api] of [['store', storeApi], ['team/live', liveApi], ['pay-statements', slipApi], ['commissions', commissionApi]]) for (const method of ['GET', 'POST']) {
    if (api['onRequest' + (method === 'GET' ? 'Get' : 'Post')]) routes[`${method} /api/${name}`] = async (req) => { const u = new URL(req.url()), r = await call(api['onRequest' + (method === 'GET' ? 'Get' : 'Post')], method, u.pathname + u.search, req.postData()); return r.status === 204 ? { status: 200, body: {} } : r; };
  }
  async function open(t, { size = 'desktop', lang = 'fr' } = {}) {
    const { ctx, page } = await realPage(h, lang, size, routes, { kiwiLiveMerchant: M });
    await page.evaluateOnNewDocument((ms) => { const Base = Date; globalThis.Date = class Date extends Base { constructor(...a) { if (a.length) super(...a); else super(Base.now() + ms); } static now() { return Base.now() + ms; } }; }, shift);
    t.defer(() => ctx.close()); t.watch(page);
    page.on('dialog', async (d) => { await d.dismiss(); });
    await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
    await sleep(600);
    await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
    for (const d of OWNER) { await page.keyboard.press(d); await sleep(50); }
    await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
    await page.waitForFunction((n) => { const r = window.__kiwiTeamV2; return r && window.Kiwi?.handlers?.['nav-equipe'] && Object.values(r.byVenue).some((l) => l.length === n); }, { timeout: 30000 }, team().members.length);
    await sleep(1200);
    return page;
  }
  /* Le code de cette personne ouvre-t-il la caisse, demandé au serveur ? Le code lui-même ne sort jamais d'ici. */
  const opens = async (id) => (await call(pinApi.onRequestPost, 'POST', '/api/pin/verify', JSON.stringify({ merchant: M, pin: codes[id] }), till)).status === 200;
  return { f, team, open, opens };
}

/* ══ The clicks and the readings both suites share ══ */
const at = process.argv.indexOf('--shots'), shots = at > 0 ? process.argv[at + 1] : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
export const same = (got, want, msg) => { assert.deepEqual(got, want, msg); console.log('  ✓ ' + msg); };
export const has = (text, want, msg) => { assert.ok(String(text).includes(want), `${msg}\n      « ${want} » missing from « ${text} »`); console.log('  ✓ ' + msg); };
export async function start(name) { const h = await harness(name); return { run: h.S.run, shop: (people) => shop(h, DAY, people), async end() { await h.close(); await h.S.finish(); } }; }

const days = (month, n, v) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${month}-${String(i + 1).padStart(2, '0')}`, v]));
/* Octobre 10 900 (4 000 + 3 100 + 152 h à 25), septembre 11 100, août 7 100. */
const DAY = '2026-10-20';
export const TEAM = () => ({
  members: [
    { id: 'sara', firstName: 'Sara', baseSalary: 4000, startDate: '2026-02-01' },
    { id: 'omar', firstName: 'Omar', baseSalary: 3100, startDate: '2026-03-01' },
    { id: 'lina', firstName: 'Lina', hourlyRate: 25, startDate: '2026-05-04' },
    { id: 'nour', firstName: 'Nour' },
  ],
  hours: { lina: { ...days('2026-09', 20, 8), ...days('2026-10', 19, 8) }, omar: days('2026-10', 19, 8) },
  shifts: { omar: { '2026-10-22': { start: '09:00', end: '17:00' } } },
});

/* ── What the page shows ── */
export const plain = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export const read = async (page, sel) => { const el = await page.$(sel); return el ? plain(await page.$eval(sel, (e) => e.textContent)) : null; };
export const seen = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 1; }, sel);
export const press = async (page, sel) => { await page.waitForSelector(sel, { visible: true, timeout: 8000 }); await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' })); await sleep(120); await page.click(sel); await sleep(350); };
export const arg = (action, id) => `[data-action="${action}"][data-arg="${id}"]`;
export const names = (page) => page.$$eval('.kt-table [data-action="kt-edit-member"]', (l) => l.map((e) => e.dataset.arg));
export const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
export const settled = async (what, ok) => { for (let i = 0; i < 60; i++) { const v = what(); if (ok(v)) return v; await sleep(100); } return what(); };

export async function team(page) { await page.evaluate(() => window.Kiwi.handlers['nav-equipe']()); await page.waitForSelector('[data-action="kt-add-member"]', { visible: true, timeout: 20000 }); await sleep(300); }
/* Planning › Heures travaillées, au mois : `back` mois avant celui-ci. */
export async function pay(page, back = 0) {
  await page.evaluate(() => window.Kiwi.handlers['nav-payroll']());
  await press(page, arg('kt-paytab', 'hours'));
  await press(page, arg('kt-period', 'month'));
  if (await page.$(arg('kt-period-nav', 'current'))) await press(page, arg('kt-period-nav', 'current'));
  for (let i = 0; i < back; i++) await press(page, arg('kt-period-nav', 'prev'));
}
export const due = async (page) => (await read(page, '.dash-genpage .kx-kpi-strip .kx-kpi .v')).replace(/ ?MAD$/, '');
export const dueOver = async (page, months) => { const out = []; for (const back of months) { await pay(page, back); out.push(await due(page)); } return out; };
export const line = (page, id) => page.evaluate((id) => {
  const tr = document.querySelector(`table.kt-h-table tbody [data-mid="${id}"]`)?.closest('tr'), text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : null);
  return tr && { tag: text(tr.querySelector('[data-kt-lastday]')), total: text(tr.querySelector('.kt-h-total b')), pay: text(tr.querySelector('.kt-h-pay b')), closed: [...tr.querySelectorAll('[data-kt-hour]')].filter((i) => i.disabled).length };
}, id);

/* ── The windows ── */
export const FORM = '.kt-ed-modal', FROM = FORM + ' [data-kt-payfrom]';
export async function type(page, sel, text) { await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); }); await page.keyboard.press('Backspace'); if (text) await page.keyboard.type(text); await sleep(200); }
export async function edit(page, id) { await press(page, arg('kt-edit-member', id)); await page.waitForSelector(FORM + ' [name="baseSalary"]', { visible: true }); await sleep(250); }
export async function pickMonth(page, label, box = FROM) {
  await press(page, box + ' .kiwi-select button, ' + box + ' button.kiwi-select-trigger');
  const found = await page.evaluateHandle((label) => [...document.querySelectorAll('.kiwi-select-popover [role="option"]')].find((o) => o.textContent.replace(/\s+/g, ' ').trim().startsWith(label)), label);
  assert.ok(found.asElement(), 'the month list offers « ' + label + ' »');
  await found.asElement().evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(120); await found.asElement().click(); await sleep(300);
}
/* « À partir de », sous la paie ou sous le taux de commission (`RATE`, dans la fiche ou dans la fenêtre d'Équipe › Commissions). */
export const RATE = '[data-kt-ratefrom]';
export const from = async (page, box = FROM) => ({ month: await read(page, box + ' .kiwi-select-trigger'), says: await read(page, box + ' .kt-ed-hint') });
export async function save(page) { await press(page, FORM + ' [data-action="kt-submit-member"]'); await page.waitForFunction((f) => !document.querySelector(f), { timeout: 8000 }, FORM); await sleep(300); }
export const ASK = '.kiwi-modal:has([data-kt-last])';
export async function lastDay(page, day) { await page.$eval('[data-kt-last]', (e, day) => { e.value = day; e.dispatchEvent(new Event('input', { bubbles: true })); }, day); await sleep(150); }
export const gone = (page) => page.waitForFunction(() => !document.querySelector('.kt-lv'), { timeout: 8000 }).then(() => sleep(300));
