#!/usr/bin/env node
/* till-repair-test · la caisse se répare seule, sans boucler ni casser le hors-ligne.
 *
 * 15 déc. 2026, Santos Rabat : des fichiers d'avant gardés sous les adresses
 * neuves, deux pos-boutique.js chargés, caisse vide deux heures. Tient :
 *   · pos-dispatch.js : un métier déclaré deux fois (deux copies du module)
 *     déclenche la réparation, ou la laisse en attente sur le chargeur si
 *     till-repair.js n'est pas encore là ;
 *   · till-repair.js : vide tous les caches et recharge ; jamais hors ligne
 *     (navigator.onLine faux, ou la sonde HEAD échoue) ; en automatique une
 *     fois par 10 min au plus ; le bouton du menu passe outre ce délai ;
 *     l'évènement « kiwi:till-repair » rend done(ok) ; une demande arrivée
 *     avant le fichier est reprise ;
 *   · les appelants : pos-boutique.js, pos-maison.js, pos-dispatch.js, les
 *     deux menus du caissier et caisse-pwa.js qui charge le fichier.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const tick = () => new Promise((r) => setTimeout(r, 0));

function page({ online = true, probe = true, now = 1_000_000, wanted = null, store = {} } = {}) {
  const ls = new Map(Object.entries(store));
  const deleted = [], listeners = {};
  let reloads = 0, probes = 0;
  const win = {
    KiwiPosDispatch: wanted ? { repairWanted: wanted } : undefined,
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    dispatchEvent: (ev) => { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  };
  win.caches = { keys: async () => ['kiwi-app-v677', 'autre'], delete: async (k) => { deleted.push(k); return true; } };   // dans un vrai navigateur, window.caches === caches
  const ctx = vm.createContext({
    window: win,
    navigator: { onLine: online },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) },
    caches: win.caches,
    fetch: async () => { probes++; if (!probe) throw new Error('offline'); return { ok: true }; },
    location: { reload: () => { reloads++; } },
    Date: { now: () => now },
    JSON, Promise, String, Array,
  });
  vm.runInContext(R('assets/till-repair.js'), ctx, { filename: 'till-repair.js' });
  return { win, ls, deleted, get reloads() { return reloads; }, get probes() { return probes; } };
}

/* ── till-repair.js ─────────────────────────────────────────────────────── */
{
  const p = page();
  ok(typeof p.win.KiwiTillRepair.run === 'function', 'KiwiTillRepair.run existe');
  const done = await p.win.KiwiTillRepair.run('deux copies', { auto: true });
  ok(done === true && p.reloads === 1, 'réparation : recharge la page');
  ok(p.deleted.length === 2, 'réparation : vide chaque cache du service worker');
  ok(/deux copies/.test(p.ls.get('kiwiTillRepairLog') || ''), 'la raison reste dans kiwiTillRepairLog');
}
{
  const p = page({ store: { kiwiTillRepairAt: String(1_000_000 - 60_000) } });
  const done = await p.win.KiwiTillRepair.run('encore', { auto: true });
  ok(done === false && p.reloads === 0 && p.deleted.length === 0, 'automatique : pas deux fois en 10 min (jamais de boucle)');
  const manual = await p.win.KiwiTillRepair.run('menu', { auto: false });
  ok(manual === true && p.reloads === 1, 'le bouton du menu passe outre le délai');
}
{
  const p = page({ store: { kiwiTillRepairAt: String(1_000_000 - 11 * 60_000) } });
  ok((await p.win.KiwiTillRepair.run('plus tard', { auto: true })) === true, 'automatique : de nouveau permis après 10 min');
}
{
  const p = page({ online: false });
  ok((await p.win.KiwiTillRepair.run('x', { auto: false })) === false && p.deleted.length === 0 && p.reloads === 0, 'hors ligne : le cache n’est jamais vidé');
  const q = page({ probe: false });
  ok((await q.win.KiwiTillRepair.run('x', { auto: false })) === false && q.deleted.length === 0, 'réseau annoncé mais injoignable (sonde HEAD) : le cache reste');
  ok(!q.ls.has('kiwiTillRepairAt'), 'une réparation refusée ne consomme pas le délai de 10 min');
}
{
  const p = page();
  let got = null;
  p.win.dispatchEvent({ type: 'kiwi:till-repair', detail: { reason: 'menu', auto: false, done: (v) => { got = v; } } });
  for (let i = 0; i < 5; i++) await tick();
  ok(got === true && p.reloads === 1, 'évènement kiwi:till-repair : répare et rend done(true)');
  const off = page({ online: false });
  let gotOff = null;
  off.win.dispatchEvent({ type: 'kiwi:till-repair', detail: { reason: 'menu', auto: false, done: (v) => { gotOff = v; } } });
  for (let i = 0; i < 5; i++) await tick();
  ok(gotOff === false, 'évènement hors ligne : done(false), le menu dit pourquoi');
}
{
  const p = page({ wanted: 'deux copies de boutique' });
  for (let i = 0; i < 5; i++) await tick();
  ok(p.reloads === 1, 'une demande arrivée avant le fichier est reprise');
}

/* ── pos-dispatch.js : un métier déclaré deux fois ───────────────────────── */
{
  const evs = [];
  const win = { dispatchEvent: (e) => { evs.push(e); return true; }, addEventListener() {} };
  const doc = { readyState: 'complete', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, classList: { add() {}, remove() {} } }), head: { appendChild() {} }, body: { appendChild() {} } };
  const ctx = vm.createContext({ window: win, document: doc, localStorage: { getItem: () => null, setItem() {} }, location: { search: '' }, console,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, setTimeout, clearTimeout });
  try { vm.runInContext(R('assets/pos-dispatch.js'), ctx); } catch (e) { ok(false, 'pos-dispatch.js se charge : ' + e.message); }
  const D = win.KiwiPosDispatch;
  const a = { id: 'boutique', mount() {} }, b = { id: 'boutique', mount() {} };
  D.register(a); D.register(a);
  ok(!evs.length && !D.repairWanted, 'même déclaration répétée : rien à réparer');
  D.register({ id: 'maison', mount() {} });
  ok(!evs.length, 'un autre métier se compte à part');
  D.register(b);
  ok(evs.length === 1 && evs[0].type === 'kiwi:till-repair' && evs[0].detail.auto === true && /deux copies de boutique/.test(evs[0].detail.reason), 'seconde copie du métier : réparation automatique demandée');
  ok(/deux copies de boutique/.test(D.repairWanted || ''), 'till-repair.js pas encore chargé : la demande attend sur le chargeur');
}

/* ── les appelants ──────────────────────────────────────────────────────── */
ok(/ensureLoaded\(entry\)\.catch\(\(err\) => \{[^]{0,600}kiwi:till-repair/.test(R('assets/pos-dispatch.js')), 'pos-dispatch.js : un métier qui ne se charge pas demande la réparation');
ok(/\/assets\/till-repair\.js\?v=\d+/.test(R('assets/caisse-pwa.js')), 'caisse-pwa.js charge till-repair.js');
ok(/id: 'repair', icon: 'refresh'/.test(R('assets/pos-boutique/me-menu.js')) && /'repair-go'/.test(R('assets/pos-boutique/me-menu.js')), 'menu boutique et maison : « Réparer la caisse », confirmé');
ok(/id: 'repair', icon: 'refresh'/.test(R('assets/caisse/till-frame.js')) && /'repair-go'/.test(R('assets/caisse/till-frame.js')), 'menu restaurant : « Réparer la caisse », confirmé');
for (const l of ['fr', 'en', 'ar']) {
  const s = R(`assets/kit/strings/till.${l}.js`);
  ok(['till.me.repair', 'till.me.repair_confirm', 'till.me.repair_go', 'till.me.repair_offline'].every((k) => s.includes(`"${k}"`)), `textes du menu en ${l}`);
}

console.log(`\n${fail ? '✗' : '✓'} till-repair-test · ${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
