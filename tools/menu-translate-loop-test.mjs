// Traduction automatique de la carte : un plat que le modèle laisse tel quel ne relance pas l'IA en boucle (audit du 26 nov. 2026).
//
// « Espresso » rendu inchangé en arabe est refusé (aucune lettre arabe), donc
// toujours « à traduire ». Le dépôt dans le store notifiait quand même, la
// notification réarmait la traduction 2,5 s plus tard : un tableau de bord
// ouvert appelait /api/ai/menu-translate jusqu'au plafond du jour. Et comme la
// pause ne vivait qu'en mémoire, chaque OUVERTURE du tableau de bord redemandait
// les mêmes plats (2 à 30 appels par jour en décembre 2026). Rejoué sur le vrai
// ensureTranslations de assets/restaurant-menu-workspace.js et sur la vraie liste
// de assets/menu-i18n.js.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ws = fs.readFileSync(path.join(ROOT, 'assets/restaurant-menu-workspace.js'), 'utf8');
const start = ws.indexOf('  async function ensureTranslations(o){');
const end = ws.indexOf('  function i18nPanel(){', start);
assert.ok(start > 0 && end > start, 'ensureTranslations and scheduleAutoTranslate found');
let checks = 0;
const ok = (v, m, d) => { assert.ok(v, m + (d ? ' · ' + d : '')); checks += 1; };

const i18nSource = fs.readFileSync(path.join(ROOT, 'assets/menu-i18n.js'), 'utf8');

/* Une page ouverte sur un magasin ; `device` est ce que le navigateur garde d'une page à l'autre. */
function harness(device = new Map(), shop = 'shop', menu = { cats: [], items: [{ id: 'esp', name: 'Espresso' }] }, now = 1_800_000_000_000) {
  const env = { calls: 0, asked: [], shops: [], notifies: 0, timers: [], now, shop, menu };
  const localStorage = { getItem: (k) => (device.has(k) ? device.get(k) : null), setItem: (k, v) => device.set(k, String(v)) };
  const page = {}, clock = { now: () => env.now };
  vm.runInNewContext(i18nSource, { window: page, document: { documentElement: { lang: 'fr' } }, localStorage, Date: clock, console });
  const real = page.KiwiMenuI18n;
  const M = { ...real, LANGS: ['ar'], langs: () => ['ar'] };
  const store = { setI18n: (lang, res) => { const n = real.apply(env.menu, lang, res, {}); env.notifies += 1; sched(); return n; } };
  const deps = {
    window: { KiwiMenuI18n: M }, D: () => env.menu, S: () => store, realSession: () => true, menuLangFeature: () => false,
    venue: () => env.shop, ui: (k) => k, toast: () => {}, i18nRefreshPanel: () => {}, isRestaurant: () => true, render: () => {},
    i18nChunks: (n) => [{ cats: n.cats, items: n.items, opts: n.opts }],
    document: { body: { classList: { contains: () => false } } },
    // Le modèle traduit le thé, et rend « Espresso » en latin.
    fetch: async (_url, init) => { const items = JSON.parse(init.body).items; env.calls += 1; env.asked.push(items.map((x) => x.id).join()); env.shops.push(JSON.parse(init.body).merchant); if (env.during) env.during();
      return { status: 200, ok: true, json: async () => ({ ok: true, items: items.map((x) => ({ id: x.id, name: x.id === 'the' ? 'أتاي' : x.name })) }) }; },
    setTimeout: (fn) => { env.timers.push(fn); return env.timers.length; }, clearTimeout: () => {},
    Date: clock,
  };
  const names = Object.keys(deps);
  const make = new Function(...names, `let i18nBusy=false,i18nTimer=0,i18nCooldown=0,i18nProgress='';\n${ws.slice(start, end)}\nreturn { ensureTranslations, scheduleAutoTranslate };`);
  const api = make(...names.map((n) => deps[n]));
  function sched() { api.scheduleAutoTranslate(); }
  return { api, env, menu, flush: async (rounds) => { for (let i = 0; i < rounds && env.timers.length; i++) { env.now += 2600; const fn = env.timers.shift(); fn(); await new Promise((r) => setTimeout(r, 0)); } } };
}
const DAY = 864e5;

{
  const h = harness();
  await h.api.ensureTranslations({ silent: true });
  await h.flush(20);
  ok(h.env.calls === 1, 'a silent run that translates nothing calls the model once, not in a loop', `${h.env.calls} calls`);
}
{
  const device = new Map(), first = harness(device);
  await first.api.ensureTranslations({ silent: true });
  const reopened = harness(device, 'shop', first.menu, first.env.now + 11 * 3600e3);
  await reopened.api.ensureTranslations({ silent: true });
  ok(reopened.env.calls === 0, 'opening the dashboard again does not ask for the same dishes', `${reopened.env.calls} calls`);
  const other = harness(device, 'other-shop', { cats: [], items: [{ id: 'esp', name: 'Espresso' }] }, first.env.now + 11 * 3600e3);
  await other.api.ensureTranslations({ silent: true });
  ok(other.env.calls === 1, 'another shop on the same device keeps its own list', `${other.env.calls} calls`);
  const later = harness(device, 'shop', first.menu, first.env.now + 8 * DAY);
  await later.api.ensureTranslations({ silent: true });
  ok(later.env.calls === 1, 'it tries again a week later', `${later.env.calls} calls`);
}
{
  const device = new Map(), first = harness(device);
  await first.api.ensureTranslations({ silent: true });
  first.menu.items.push({ id: 'the', name: 'Thé à la menthe' });
  const next = harness(device, 'shop', first.menu, first.env.now + 3600e3);
  await next.api.ensureTranslations({ silent: true });
  await next.flush(20);
  ok(next.env.asked[0] === 'esp,the' && next.menu.items[1].i18n.ar.name === 'أتاي', 'a new dish is translated at once', next.env.asked.join(' | '));
  ok(next.env.calls === 1, 'and the dish already declined is not asked for a third time', `${next.env.calls} calls`);
}
{
  const h = harness();
  await h.api.ensureTranslations({ silent: true });
  await h.api.ensureTranslations({ silent: false });
  ok(h.env.calls === 2, 'the owner\'s own « Traduire ce qui manque » still runs at once', `${h.env.calls} calls`);
}
{
  // Le patron passe à son deuxième commerce pendant que l'IA répond : les deux cartes ont le même identifiant de plat (commerce copié).
  const h = harness(new Map(), 'cafe', { cats: [], items: [{ id: 'the', name: 'Thé vert' }] });
  const second = { cats: [], items: [{ id: 'the', name: 'Thé vert' }] };
  h.env.during = () => { h.env.during = null; h.env.shop = 'salon'; h.env.menu = second; };
  await h.api.ensureTranslations({ silent: true });
  ok(!second.items[0].i18n, 'an answer asked for one shop is never written into the shop opened meanwhile');
  await h.flush(20);
  ok(h.env.shops.join() === 'cafe,salon' && second.items[0].i18n.ar.name === 'أتاي', 'the shop now open gets its own translation', h.env.shops.join());
}
console.log(`✓ menu-translate-loop-test : ${checks} contrôles (un plat que le modèle laisse en latin ne relance la traduction ni en boucle, ni à chaque ouverture)`);
