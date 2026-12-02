#!/usr/bin/env node
/* Kiwi · till-inventory-right-test · « Gérer les articles depuis la caisse »
 * devient un droit comme les autres (scorecard 603, 2 Dec 2026).
 *
 * Avant : une case sur la fiche (members[].tillInventory) pendant que tous les
 * autres droits vivent dans Équipe › Droits. Maintenant :
 *   - le catalogue porte catalog.till (tenu à la caisse), le rôle Manager l'a,
 *     Caisse, Service et Magasinier non ;
 *   - à l'activation des droits, « garder ses droits d'aujourd'hui » reprend
 *     la case : un membre coché garde le droit, un manager aussi ;
 *   - droits activés, la caisse lit le droit de la personne au pavé, plus la
 *     case ; tant qu'ils ne le sont pas, la case et la règle d'avant tiennent ;
 *   - la fiche montre le droit en lecture seule, avec le chemin vers Droits,
 *     et n'écrit plus la case.
 * L'interrupteur opérateur (caisseInventoryAdmin) reste la porte devant tout.
 *   node tools/till-inventory-right-test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let n = 0, bad = 0;
const ok = (cond, msg, detail) => { if (cond) { n++; console.log('  ✓ ' + msg); } else { bad++; console.log('  ✗ ' + msg + (detail ? ' · ' + detail : '')); } };

/* ── Le catalogue ─────────────────────────────────────────────────────── */
console.log('■ the right in the catalogue');
const Catalog = require(path.join(root, 'assets/permissions-catalog.js'));
const right = Catalog.BY_ID['catalog.till'];
ok(!!right, 'catalog.till exists');
ok(right && right.check === 'till' && right.at === 'till', 'held by the till, used at the till');
ok(right && ['fr', 'en', 'ar'].every((l) => typeof right[l] === 'string' && right[l] && right.can && right.can[l]), 'labelled in French, English and Arabic');
ok(Catalog.GROUPS.find((g) => g.id === 'catalog').perms.some((p) => p.id === 'catalog.till'), 'in the Catalogue group, next to catalog.edit');
ok(Catalog.presetPerms('manager').includes('catalog.till'), 'the Manager role has it (managers always could)');
ok(['cashier', 'server', 'stock'].every((p) => !Catalog.presetPerms(p).includes('catalog.till')), 'Caisse, Service and Magasinier do not by default');

/* ── L'activation reprend la case ─────────────────────────────────────── */
console.log('■ activation keeps what each person has today');
const P = await import(pathToFileURL(path.join(root, 'functions/api/_permissions.js')).href);
ok(P.legacyPerms('Caissière', { tillInventory: true }).perms.includes('catalog.till'), 'a ticked cashier keeps it');
ok(!P.legacyPerms('Caissière', { tillInventory: false }).perms.includes('catalog.till'), 'an unticked cashier does not get it');
ok(!P.legacyPerms('Vendeur').perms.includes('catalog.till'), 'no member given: nothing more than before');
ok(P.legacyPerms('Gérante').perms.includes('catalog.till') && P.legacyPerms('Manager').perms.includes('catalog.till'), 'a manager title keeps it');
ok(P.legacyPerms('Propriétaire').perms.includes('catalog.till'), 'an owner title keeps it');
/* rosterFor carries the tick from the team document, never a code. */
const teamDoc = { members: [
  { id: 'm1', firstName: 'Sara', lastName: 'Idrissi', function: 'Caissière', tillInventory: true, pinCode: '9911' },
  { id: 'm2', firstName: 'Yassine', lastName: 'Amrani', function: 'Vendeur' },
] };
const db = { prepare: (q) => ({ bind: () => ({
  first: async () => (/feature = 'team'/.test(q) ? { data: JSON.stringify(teamDoc) } : null),
  all: async () => ({ results: [] }),
}) }) };
const roster = await P.rosterFor({ DB: db }, 'boutique-test');
const sara = roster.find((m) => m.key === 'm1'), yas = roster.find((m) => m.key === 'm2');
ok(sara && sara.tillInventory === true && yas && yas.tillInventory === false, 'the roster carries the tick');
ok(!JSON.stringify(roster).includes('9911'), 'and never a code');
ok(P.legacyPerms(sara.role, sara).perms.includes('catalog.till') && !P.legacyPerms(yas.role, yas).perms.includes('catalog.till'), 'today, computed from the roster');
const route = fs.readFileSync(path.join(root, 'functions/api/permissions.js'), 'utf8');
ok(!/legacyPerms\(m\.role\)/.test(route) && (route.match(/legacyPerms\(m\.role, m\)/g) || []).length >= 3, 'the preview and the activation pass the member, everywhere');

/* ── La caisse lit le droit ───────────────────────────────────────────── */
console.log('■ the till reads the right once permissions are on');
function store() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}
const SLUG = 'boutique-test';
globalThis.window = globalThis;
globalThis.localStorage = store();
globalThis.sessionStorage = store();
globalThis.document = { addEventListener() {} };
globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: { members: [
  { id: 'm1', firstName: 'Sara', lastName: 'Idrissi', function: 'Caissière', tillInventory: true, venueSlug: SLUG },
] } }) });
vm.runInThisContext(fs.readFileSync(path.join(root, 'assets/staff-roles.js'), 'utf8'), { filename: 'staff-roles.js' });
localStorage.setItem('kiwiPairedVenue', JSON.stringify({ merchant: SLUG, type: 'boutique' }));
const mod = await import(pathToFileURL(path.join(root, 'assets/till-inventory-access.js')).href + '?r=1');
await mod.refreshTillInventoryStaff();
window.KiwiConfig = { features: { caisseInventoryAdmin: true }, pins: [{ id: 'p1' }] };
const as = (name, role) => { window.KiwiStaff = { name, role }; };
let rights = null;   // null: permissions not activated in this shop
window.KiwiStaffPerms = { can: (perm, who) => (rights === null ? null : (perm === 'catalog.till' ? !!rights[(who || window.KiwiStaff).name] : null)) };

as('Sara Idrissi', 'Caissière');
ok(mod.tillInventoryAllowed() === true, 'not activated: the tick still decides (ticked cashier)');
as('Yassine Amrani', 'Vendeur');
ok(mod.tillInventoryAllowed() === false, 'not activated: unticked seller refused');

rights = { 'Yassine Amrani': true };
ok(mod.tillInventoryAllowed() === true, 'activated: a seller given the right in Droits edits, tick or not');
as('Sara Idrissi', 'Caissière');
ok(mod.tillInventoryAllowed() === false, 'activated: the old tick alone no longer opens the door');
ok(/Droits/.test(mod.tillInventoryRefusal()), 'the refusal names Équipe › Droits');
as('Hind', 'Gérante');
ok(mod.tillInventoryAllowed() === false, 'activated: a manager whose right was removed is refused');
as('Nadia', 'Propriétaire');
ok(mod.tillInventoryAllowed() === true, 'the owner always can');
window.KiwiConfig = { features: {}, pins: [{ id: 'p1' }] };
as('Yassine Amrani', 'Vendeur');
ok(mod.tillInventoryAllowed() === false, 'the operator switch stays the door in front of everything');
window.KiwiConfig = { features: { caisseInventoryAdmin: true }, pins: [{ id: 'p1' }] };
as('Inconnu', 'Vendeur');
rights = {};
window.KiwiStaffPerms.can = () => null;   // a person missing from the till copy
ok(mod.tillInventoryAllowed() === false, 'unknown person in the copy: the old rule (not ticked) answers');

/* ── La fiche montre, Droits décide ───────────────────────────────────── */
console.log('■ the profile mirrors the right');
const rules = require(path.join(root, 'assets/team/access-rules.js'));
ok(typeof rules.tillRight === 'function', 'access-rules exposes tillRight');
if (typeof rules.tillRight === 'function') {
  const pay = { ok: true, configured: true, staff: [{ key: 'm1', perms: ['catalog.till', 'money.cash'] }, { key: 'm2', perms: ['money.cash'] }] };
  ok(rules.tillRight(pay, 'm1') === 'on', 'granted in Droits: shown on');
  ok(rules.tillRight(pay, 'm2') === 'off', 'not granted: shown off');
  ok(rules.tillRight(pay, 'm-new') === 'later', 'a new person: set in Droits after saving');
  ok(rules.tillRight({ ok: true, configured: false, staff: [] }, 'm1') === null, 'not activated: the tickbox stays');
  ok(rules.tillRight(null, 'm1') === null && rules.tillRight({ error: 'forbidden-merchant' }, 'm1') === null, 'no answer: the tickbox stays');
}
const ui = fs.readFileSync(path.join(root, 'assets/team/profile-ui.js'), 'utf8');
ok(/data-kt-tillinv/.test(ui) && /tillRight\(/.test(ui) && /\/api\/permissions\?merchant=/.test(ui), 'the editor asks /api/permissions and swaps the box for the mirror');
ok(/data-action="nav-permissions"/.test(ui.slice(ui.indexOf('tillRight('))), 'the mirror links to Droits');
for (const lang of ['fr', 'en', 'ar']) {
  const block = ui.slice(ui.indexOf('const TILL_RIGHT'), ui.indexOf('function tillInvMirror')).split('\n').find((l) => l.trim().startsWith(lang + ': {')) || '';
  ok(/edTillInvOn:/.test(block) && /edTillInvOff:/.test(block) && /edTillInvLater:/.test(block) && /edTillInvDroits:/.test(block), lang + ': the mirror strings');
}

console.log(`\ntill-inventory-right: ${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
