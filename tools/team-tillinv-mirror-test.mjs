#!/usr/bin/env node
/* Rating 22, team#A0/A1 : dans la fiche d'un membre, la case « inventaire à la
 * caisse » reflète le droit catalog.till lu dans /api/permissions
 * (assets/team/profile-ui.js › tillInvMirror). La lecture n'avait pas
 * d'échéance et un échec laissait l'ancienne case sans un mot. Ici le vrai
 * bloc, horloge simulée : une lecture qui pend s'arrête à 12 s, un échec (réseau,
 * 5xx) le dit traduit avec « Réessayer », qui relit ; une réponse lue garde le
 * comportement d'avant. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(process.env.PROFILE_UI_SRC || new URL('../assets/team/profile-ui.js', import.meta.url), 'utf8');
const a = src.indexOf('  const TILL_RIGHT = {'), b = src.indexOf("  handlers['kt-add-member']", a);
assert.ok(a > 0 && b > a, 'tillInvMirror block found');
const rules = fs.readFileSync(new URL('../assets/team/access-rules.js', import.meta.url), 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };

function bench({ lang = 'fr', fetchImpl }) {
  const timers = [];
  let now = 0;
  const box = { isConnected: true, innerHTML: '<label>ancienne case</label>', retry: null,
    querySelector: (sel) => (sel === '[data-kt-tillinv-retry]' && /data-kt-tillinv-retry/.test(box.innerHTML) ? { addEventListener: (_, fn) => { box.retry = fn; } } : null) };
  const el = { querySelector: (sel) => (sel === '[data-kt-tillinv]' ? box : null) };
  const ctx = vm.createContext({
    fetch: fetchImpl, Promise, Object, JSON, String, Array, AbortController, encodeURIComponent,
    setTimeout: (fn, ms) => { const t = { fn, at: now + ms, live: true }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.live = false; },
    teamSlug: () => 'test-kiwi', trLang: () => lang, esc: (v) => String(v),
    t: () => ({ edTillInv: 'Inventaire à la caisse' }),
  });
  const accessRules = vm.runInContext('(function(){var module={exports:{}};var exports=module.exports;var define;' + rules.replace(/^\s*export\s+/m, '') + ';return module.exports;})()', ctx);
  ctx.core = { accessRules: accessRules && accessRules.tillRight ? accessRules : (ctx.KiwiAccessRules || ctx.KiwiTeamAccessRules) };
  vm.runInContext(src.slice(a, b) + '\nthis.tillInvMirror = tillInvMirror;', ctx);
  const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  return { box, run: () => ctx.tillInvMirror(el, 'mem-1'), tick,
    async advance(ms) { const end = now + ms; for (;;) { const t = timers.filter((x) => x.live && x.at <= end).sort((x, y) => x.at - y.at)[0]; if (!t) break; now = t.at; t.live = false; t.fn(); await tick(); } now = end; await tick(); } };
}
const hang = (url, init) => new Promise((_, reject) => { init.signal && init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
const granted = { ok: true, configured: true, staff: [{ key: 'mem-1', perms: ['catalog.till'] }] };
const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

console.log('team-tillinv-mirror-test');
{
  const h = bench({ fetchImpl: hang });
  h.run(); await h.tick();
  ok(/ancienne case/.test(h.box.innerHTML), 'while the read is out, the box is untouched');
  await h.advance(12000);
  ok(/data-kt-tillinv-ro="unavailable"/.test(h.box.innerHTML) && /Droits non lus/.test(h.box.innerHTML), 'a hanging read stops at 12 s and says the permissions were not read');
  ok(/Réessayer/.test(h.box.innerHTML) && typeof h.box.retry === 'function', 'with a « Réessayer » button');
}
{
  let calls = 0, mode = 'down';
  const h = bench({ lang: 'ar', fetchImpl: (url, init) => { calls++; return mode === 'down' ? Promise.reject(new TypeError('Failed to fetch')) : reply(200, granted)(); } });
  h.run(); await h.tick();
  ok(/لم تُقرأ الحقوق/.test(h.box.innerHTML) && /أعد المحاولة/.test(h.box.innerHTML), 'a network failure is said in the dashboard language (Arabic here)');
  mode = 'up';
  h.box.retry(); await h.tick();
  ok(calls === 2 && /data-kt-tillinv-ro="on"/.test(h.box.innerHTML), '« Réessayer » reads again and shows the right once it answers');
}
{
  const h = bench({ fetchImpl: reply(503, { error: 'unavailable' }) });
  h.run(); await h.tick();
  ok(/data-kt-tillinv-ro="unavailable"/.test(h.box.innerHTML), 'a 5xx answer is not read as « no opinion »');
}
{
  const h = bench({ fetchImpl: reply(200, granted) });
  h.run(); await h.tick();
  ok(/data-kt-tillinv-ro="on"/.test(h.box.innerHTML) && /Oui, accordé dans Droits/.test(h.box.innerHTML), 'a granted right still reads « Oui, accordé dans Droits »');
  const h2 = bench({ fetchImpl: reply(200, { ok: true, configured: false }) });
  h2.run(); await h2.tick();
  ok(/ancienne case/.test(h2.box.innerHTML), 'permissions not configured: the original box stays, as before');
}
console.log(`✓ team-tillinv-mirror-test · ${checks} checks`);
