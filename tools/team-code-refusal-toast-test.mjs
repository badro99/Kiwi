// Un refus du serveur sur les codes de l'équipe se dit à l'écran (Mabs, 7 déc. 2026).
// L'opérateur avait enregistré « Achraf 2 » : /api/admin/roster répondait 409 ou 429,
// syncPins rendait false, personne ne regardait, et la caisse gardait les anciens codes.
// Ce test charge le vrai assets/merchant-config.js, simule le serveur et vérifie :
//   - 409, 429, 403, 400, 5xx sur /api/admin/roster ou /api/config → un toast « non enregistrés »
//     forcé (l'éditeur est un tiroir), qui ne montre jamais un code ;
//   - une panne réseau → aucun toast (la reprise hors ligne s'en charge) ;
//   - sur un document de la boutique (/api/store), un refus net (droits, session) se dit aussi ;
//   - un succès → aucun toast de refus.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/merchant-config.js'), 'utf8');
let failed = 0, passed = 0;
const ok = (cond, label) => { if (cond) { passed++; console.log('  ✓ ' + label); } else { failed++; console.log('  ✗ ' + label); } };

const CODE = '4826';   // un code factice de test : il ne doit jamais apparaître dans un toast

function load({ operator, lang = 'fr', respond }) {
  const toasts = [];
  const calls = [];
  const store = new Map();
  const venue = operator
    ? { id: 'scoped', slug: 'shop-test', name: 'Shop Test', custom: true }
    : { id: 'v1', slug: 'shop-test', name: 'Shop Test', custom: true };
  const window = {
    location: { search: operator ? '?merchant=shop-test' : '' },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => venue, slugOf: () => 'shop-test' },
    KiwiI18n: { getLang: () => lang },
    Kiwi: { toast: (msg, opts) => toasts.push({ msg, opts }) },
  };
  const ctx = {
    window, location: window.location, URLSearchParams,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: null, documentElement: { setAttribute() {}, removeAttribute() {} } },
    fetch: (url, init) => { calls.push({ url: String(url), body: init && init.body }); return respond(String(url)); },
    console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, Promise, JSON, Date, Math,
  };
  Object.assign(window, ctx);   // comme dans un navigateur : window est le global
  window.window = window.self = window;
  vm.createContext(window);
  vm.runInContext(src, window, { filename: 'merchant-config.js' });
  const KC = window.KiwiConfig;
  if (operator) KC.confirmScope('shop-test');
  return { KC, toasts, calls };
}

const reply = (status, body) => () => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const pins = [{ memberId: 'm-2', code: CODE, name: 'Achraf 2', role: 'Caissier' }];
const flush = () => new Promise((r) => setTimeout(r, 0));

async function scenario(label, opts, check) {
  const t = load(opts);
  const res = await t.KC.syncPins(pins);
  await flush();
  check(t, res, label);
}

const refused = (t) => t.toasts.filter((x) => /non enregistrés|not saved|ما تسجّلوش/.test(x.msg));
const clean = (t) => t.toasts.every((x) => !x.msg.includes(CODE));

console.log('team code refusal toast');

await scenario('operator 409 staff-code-taken', { operator: true, respond: reply(409, { error: 'staff-code-taken' }) }, (t, res, l) => {
  ok(t.calls.some((c) => c.url === '/api/admin/roster') && !t.calls.some((c) => c.url === '/api/config'), l + ': goes to the operator roster route');
  ok(res === false, l + ': syncPins still answers false');
  const r = refused(t);
  ok(r.length === 1 && /propriétaire/.test(r[0].msg), l + ': one refusal toast naming the owner clash');
  ok(r[0] && r[0].opts && r[0].opts.force === true && r[0].opts.type === 'danger', l + ': forced over the drawer, as a danger');
  ok(clean(t), l + ': no code in the toast');
});

await scenario('operator 429', { operator: true, respond: reply(429, { error: 'too_many_attempts', retry_after: 540 }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /9 min/.test(r[0].msg), l + ': says when to retry, in minutes');
});

await scenario('operator 403 operator-code-required', { operator: true, respond: reply(403, { error: 'operator-code-required' }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /code opérateur/.test(r[0].msg), l + ': asks for the operator code');
});

await scenario('operator 400 too-many-new-codes', { operator: true, respond: reply(400, { error: 'too-many-new-codes', max: 4 }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /4 nouveaux codes/.test(r[0].msg), l + ': names the per-save limit');
});

await scenario('owner 409 duplicate-staff-code', { operator: false, respond: reply(409, { error: 'duplicate-staff-code', members: [{ memberId: 'a', name: 'Ikram' }, { memberId: 'b', name: 'Touaiba' }] }) }, (t, res, l) => {
  ok(t.calls[0] && t.calls[0].url === '/api/config', l + ': goes to /api/config');
  const r = refused(t);
  ok(r.length === 1 && /Ikram, Touaiba/.test(r[0].msg), l + ': names the two people, not the code');
  ok(clean(t), l + ': no code in the toast');
});

await scenario('owner 403 tier', { operator: false, respond: reply(403, { error: 'tier', need: 'manager' }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /gérant/.test(r[0].msg), l + ': explains the locked session');
});

await scenario('owner 503 without a body', { operator: false, respond: () => Promise.resolve({ ok: false, status: 503, json: () => Promise.reject(new Error('html')) }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /Réessayez/.test(r[0].msg), l + ': generic retry message');
});

await scenario('arabic 409', { operator: true, lang: 'ar', respond: reply(409, { error: 'staff-code-taken' }) }, (t, res, l) => {
  const r = refused(t);
  ok(r.length === 1 && /مول المحل/.test(r[0].msg) && !/[A-Za-z]{4,}/.test(r[0].msg), l + ': written in Arabic');
  ok(!!r[0] && !r[0].msg.includes('\u2014'), l + ': no em dash');
});

await scenario('network failure', { operator: true, respond: () => Promise.reject(new TypeError('Failed to fetch')) }, (t, res, l) => {
  ok(res === false, l + ': answers false');
  ok(t.toasts.length === 0, l + ': stays quiet, the retry handles it');
});

await scenario('success', { operator: false, respond: reply(200, { ok: true, pins: [{ name: 'Achraf 2', role: 'Caissier' }] }) }, (t, res, l) => {
  ok(res === true, l + ': answers true');
  ok(refused(t).length === 0, l + ': no refusal toast');
});

// Le même refus sur un document de la boutique (/api/store, via cloud-doc.js) : la page le dit.
/* 9 déc. 2026 : chaque ouverture du tableau de bord renvoyait les codes inchangés ;
   l'écran verrouillé (palier sous gérant) affichait « non enregistrés » à chaque fois. */
console.log('automatic push from the locked dashboard');
{
  const t = load({ operator: false, respond: reply(403, { error: 'tier', need: 'manager' }) });
  const res = await t.KC.syncPins(pins, { auto: true });
  await flush();
  ok(res === false && refused(t).length === 0, 'automatic push refused for tier: no toast, nobody typed anything');
  const t2 = load({ operator: false, respond: reply(403, { error: 'tier', need: 'manager' }) });
  await t2.KC.syncPins(pins);
  await flush();
  ok(refused(t2).length === 1 && /gérant ou de propriétaire/.test(refused(t2)[0].msg), 'a codes change typed by hand and refused for tier is still said');
  const t3 = load({ operator: false, respond: reply(409, { error: 'staff-code-taken' }) });
  await t3.KC.syncPins(pins, { auto: true });
  await flush();
  ok(refused(t3).length === 1, 'an automatic push refused for any other reason is still said');
}
{
  const t = load({ operator: false, respond: reply(403, { error: 'tier', need: 'manager' }) });
  await t.KC.syncPins(pins, { auto: true });
  ok(t.calls.length === 1, 'the automatic push still goes out (the server decides)');
}

/* 14 déc. 2026 : toute modification d'Équipe (horaires, planning, une fiche venue
   d'un autre appareil) renvoyait les mêmes codes, hors envoi automatique ; sur la
   session verrouillée, « non enregistrés » revenait sans qu'un code ait bougé. */
console.log('unchanged codes are not sent again');
{
  const t = load({ operator: false, respond: reply(403, { error: 'tier', need: 'manager' }) });
  await t.KC.syncPins(pins, { auto: true });
  const res = await t.KC.syncPins(pins.map((p) => ({ ...p })));
  await flush();
  ok(t.calls.length === 1, 'the same list after the automatic push makes no request');
  ok(res === true && refused(t).length === 0, 'and no refusal toast: the server already has these codes');
  await t.KC.syncPins([{ ...pins[0], code: '4827' }]);
  await flush();
  ok(t.calls.length === 2 && refused(t).length === 1, 'a code that really changed is sent, and its refusal is said');
  await t.KC.syncPins([{ ...pins[0], code: '4827' }]);
  await flush();
  ok(t.calls.length === 3, 'a refused change is sent again next time (it is still not saved)');
}
{
  const t = load({ operator: false, respond: reply(200, { ok: true, pins: [{ name: 'Achraf 2', role: 'Caissier' }] }) });
  await t.KC.syncPins(pins);
  await t.KC.syncPins(pins);
  ok(t.calls.length === 1, 'a list the server just took is not sent twice');
  await t.KC.syncPins([{ ...pins[0], name: 'Achraf Deux' }]);
  ok(t.calls.length === 2, 'a renamed person is sent');
}

console.log('store document refusal toast (dashboard-pwa.js)');
function loadPwa(lang = 'fr') {
  const toasts = [], on = {};
  const el = () => ({ classList: { add() {}, contains: () => false }, setAttribute() {}, appendChild() {}, remove() {} });
  const window = {
    addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); },
    matchMedia: () => ({ matches: false }), navigator: {},
    Kiwi: { toast: (msg, opts) => toasts.push({ msg, opts }) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: el, head: el(), body: null, documentElement: Object.assign(el(), { lang }) },
    console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, JSON, Date, Math,
  };
  window.window = window.self = window; window.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  vm.createContext(window);
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/dashboard-pwa.js'), 'utf8'), window, { filename: 'dashboard-pwa.js' });
  const push = (detail) => (on['kiwi:doc-push'] || []).forEach((fn) => fn({ detail }));
  return { toasts, push };
}
{
  const p = loadPwa();
  p.push({ feature: 'discountpolicy', ok: false, status: 403, transient: false, error: 'tier' });
  ok(p.toasts.length === 1 && /n’a pas ce droit/.test(p.toasts[0].msg) && p.toasts[0].opts.force === true, 'a tier refusal on a store document is said, over any drawer');
  p.push({ feature: 'discountpolicy', ok: false, status: 403, transient: false, error: 'tier' });
  ok(p.toasts.length === 1, 'said once per document, not at every retry');
  p.push({ feature: 'discountpolicy', ok: true, status: 200, transient: false, error: '' });
  p.push({ feature: 'discountpolicy', ok: false, status: 403, transient: false, error: 'tier' });
  ok(p.toasts.length === 2, 'said again after a success then a new refusal');
  p.push({ feature: 'loyalty', ok: false, status: 401, transient: false, error: 'unauthorized' });
  ok(p.toasts.length === 3 && /expiré/.test(p.toasts[2].msg), 'an expired session is named');
  p.push({ feature: 'menu', ok: false, status: 0, transient: true, error: 'TypeError' });
  p.push({ feature: 'menu', ok: false, status: 503, transient: true, error: 'write-failed' });
  ok(p.toasts.length === 3, 'network and 5xx stay quiet here (the retry banner handles them)');
  p.push({ feature: 'team', ok: false, status: 403, transient: false, error: 'tier' });
  p.push({ feature: 'reservations', ok: false, status: 409, transient: false, error: 'slot-unavailable' });
  p.push({ feature: 'promotions', ok: false, status: 400, transient: false, error: 'bad-promotion' });
  ok(p.toasts.length === 3, 'Team, Reservations and business refusals keep their own screen');
  const ar = loadPwa('ar');
  ar.push({ feature: 'employee-access', ok: false, status: 409, transient: false, error: 'staff-code-key-unavailable' });
  ok(ar.toasts.length === 1 && /الخادم/.test(ar.toasts[0].msg) && !ar.toasts[0].msg.includes('—'), 'Arabic, no em dash');
}

console.log(failed ? `✗ team code refusal toast: ${failed} failed, ${passed} passed` : `✓ team code refusal toast: ${passed} checks`);
process.exit(failed ? 1 : 0);
