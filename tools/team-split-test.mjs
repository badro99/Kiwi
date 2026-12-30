import planningSourceHelper from './planning-test-source.cjs';
import dashboardDependencies from './dashboard-dependencies.cjs';
/* Byte-exact profile extraction, loading, API and live-state equivalence. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import teamSource from './team-test-source.cjs';
import owners from './team-owners-test-source.cjs';
const read = file => fs.readFileSync(file, 'utf8');
const hash = value => createHash('sha256').update(value).digest('hex');
const original = gunzipSync(fs.readFileSync('tools/fixtures/team/original.js.gz')).toString();
const map = JSON.parse(read('tools/fixtures/team/split.json'));
const core = owners.frozenFile('assets/team.js'), part = owners.frozenFile('assets/team/profile-ui.js'), hours = owners.frozenFile('assets/team-hours.js');
const runtime = owners.runtimeSource();
/* Second stage moved the role catalogue out of core; it loads first (team-catalog-split-test). */
const catalog = read('assets/team/catalog.js');
assert.equal(hash(original), map.sha256);
for (const segment of [...map.segments, ...map.moved]) {
  const body = original.slice(segment.start, segment.end);
  assert.equal(hash(body), segment.sha256, segment.name);
  assert.ok(part.includes(body), segment.name + ': entire section unchanged');
  assert.ok(!core.includes(body), segment.name + ': removed from core');
  assert.ok(teamSource(true).includes(body), segment.name + ': source tests inspect current bodies');
}
assert.ok(core.split('\n').length < 2000, 'core shrank with the catalogue split');
assert.doesNotMatch(part, /\bwith\s*\(|\bnew Proxy\b/);
const graph = dashboardDependencies(read('dashboard.html'));
const coreAt = graph.indexOf('src="assets/team.js?');
const profileAt = graph.indexOf('src="assets/team/profile-ui.js?');
const hoursAt = graph.indexOf('src="assets/team-hours.js?');
assert.ok(coreAt >= 0 && profileAt > coreAt && hoursAt > profileAt, 'team model precedes first-use profile and hours owners');
for (const src of [catalog, core, part, hours]) new vm.Script(src);
vm.runInNewContext(catalog + '\n' + core + '\n' + part, { window: {} });
/* Seule retouche revue depuis la découpe : le bouton « Droits » (assets/team/roster-list.js,
 * 21 nov.) posé dans l'en-tête par une enveloppe, le fragment déplacé restant octet pour octet. */
const withPermissions = (html, lang) => html.replace('<div class="eq-head-acts">', '<div class="eq-head-acts"><button class="btn-slim" type="button" data-action="nav-permissions"><i data-lucide="users" style="width:13px;height:13px" aria-hidden="true"></i><span>'
  + ({ fr: 'Droits', en: 'Permissions', ar: 'الحقوق' })[lang] + '</span></button>');
/* Revue du 18 déc. 2026 (gabarit de page, docs/specs/page-template.md) : la page Équipe n'écrit plus son propre
 * en-tête, ses pastilles, ses tuiles ni son tableau, elle compose les pièces partagées (Kiwi.pageHead, .kpg-tabs,
 * .kx-kpi, .kpg-card, table.kpg-rows). Le balisage n'est donc plus octet pour octet celui d'avant ; ce que la
 * découpe protège reste vérifié : chaque action (data-action) et chaque mot affiché de l'ancien rendu se retrouvent
 * dans le nouveau, et inversement. Le fragment déplacé, lui, reste comparé octet pour octet plus haut. */
const shape = (html) => ({
  actions: [...new Set([...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]))].sort(),
  words: [...new Set(html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').toLowerCase().split(/[\s·,.:;|()\/+\-–]+/).filter(Boolean))].sort(),
});
/* Sans personne dans l'équipe, la page n'offre plus que l'état vide et son bouton : ni filtres ni tuiles à zéro. Tout ce
 * qu'elle propose alors existait déjà dans l'ancien rendu. */
/* 25 déc. 2026 (team/leaving.js) : la fiche demande depuis quel mois vaut une paie qui change. Ce champ et sa règle CSS mis à part, les fenêtres sont celles d'avant.
 * Et la fiche disait la monnaie deux fois, « 5 000 MAD MAD / mois » (salary-history-screens-test) : une seule suffit. */
const dialogs = (modals) => JSON.stringify(modals).replace(/<label class=\\"kt-ed-f kt-ed-wide\\" data-f=\\"payFrom\\"[\s\S]*?<\/label>/g, '').replace(/\.kt-ed \.kt-ed-f\[hidden\] \{ display: none; \}/g, '').replace(/ MAD <i>/g, ' <i>').replace(/(\\n|\s)+/g, ' ');
const within = (a, b) => ({ actions: a.actions.filter((x) => !b.actions.includes(x)), words: a.words.filter((x) => !b.words.includes(x)) });
function realm(source, lang) {
  const modals = [], notices = [], events = [], nodes = new Map();
  const classList = { add() {}, remove() {}, contains() { return false; }, toggle() {} };
  const element = () => ({ innerHTML: '', textContent: '', style: {}, classList,
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, contains() { return false; } });
  const root = element();
  const venue = { type: 'boutique', name: 'Test', custom: false };
  const context = vm.createContext({ console, FormData: class { entries() { return []; } }, Intl, Date, Math: Object.assign(Object.create(Math), { random: () => 0.25 }),
    localStorage: { getItem() { return null; }, setItem() {} }, navigator: {},
    document: { readyState: 'loading', documentElement: { lang }, body: { classList },
      querySelector: sel => sel === '[data-equipe-root]' ? root : null,
      querySelectorAll: () => [], createElement: element, head: { appendChild() {} },
      addEventListener: (name, fn) => events.push(name) },
    setTimeout() { return 1; }, clearTimeout() {}, Event: class {},
    addEventListener() {}, dispatchEvent() {}, scrollTo() {},
    Kiwi: { handlers: {}, toast: (...args) => notices.push(args),
      pageHead: (o) => '<h1>' + o.title + '</h1><p>' + (o.subtitle || '') + '</p>' + (o.actions || ''), pageMore: (h) => h,
      modal: options => { const modal = { el: element(), close() {} }; modals.push(options); return modal; } },
    KiwiI18n: { getLang: () => lang }, KiwiVenue: { getCurrentVenueData: () => venue, isCustom: () => false },
  });
  context.window = context;
  vm.runInContext(source, context);
  return { context, root, modals, notices, events, venue };
}
for (const lang of ['fr', 'en', 'ar']) {
  const before = realm(original + '\n' + hours, lang);
  const after = realm(read('assets/planning-core.js') + '\n' + catalog + '\n' + runtime, lang);   // la page charge planning-core avant team.js
  assert.ok(Object.isFrozen(after.context.Kiwi.__teamProfileCore));
  /* jobName joined KiwiTeam on purpose (30 Nov 2026): the permissions page shows job titles in the reader's language. */
  assert.deepEqual(Object.keys(after.context.KiwiTeam).filter((k) => k !== 'jobName' && k !== 'ready').sort(), Object.keys(before.context.KiwiTeam).sort());
  /* ready joined on 30 Dec 2026: it meets the shop's team before its page is opened (assets/sky/sample-week.js, the real margin of the demo). Both are called: a name in the reader's language, and a team that is there. */
  { const K = after.context.KiwiTeam; K.ready(); assert.ok(K.jobName('serveur') && K.roster().length > 0, 'KiwiTeam answers before its page is opened'); }
  /* 25 déc. 2026 (team/leaving.js) : retirer quelqu'un demande son dernier jour. La fenêtre est neuve (team-leaving-browser-test) et trois actions s'ajoutent. */
  const LEAVING = ['kt-confirm-erase', 'kt-erase-member', 'kt-stay-member'];
  assert.deepEqual(Object.keys(after.context.Kiwi.handlers).filter((k) => !LEAVING.includes(k)).sort(), Object.keys(before.context.Kiwi.handlers).sort());
  assert.deepEqual(after.events.filter(name => name !== 'kiwi:request-wake').sort(), [...before.events].sort());
  assert.equal(after.events.filter(name => name === 'kiwi:request-wake').length, 1, 'one push wake listener added by request pacing');
  for (const r of [before, after]) r.context.Kiwi.handlers['nav-equipe']();
  assert.deepEqual(shape(after.root.innerHTML), shape(withPermissions(before.root.innerHTML, lang)), 'roster actions and words ' + lang);
  const id = after.context.__kiwiTeamV2.byVenue.boutique[0].id;
  for (const action of ['kt-add-member', 'kt-edit-member', 'kt-view-profile']) {
    before.context.Kiwi.handlers[action](null, id);
    after.context.Kiwi.handlers[action](null, id);
    assert.equal(hash(dialogs(after.modals)), hash(dialogs(before.modals)), action + ' ' + lang);
  }
  const observed = [];
  after.context.Kiwi.__teamProfileCore.onState((active, team) => observed.push([active, team]));
  after.context.__kiwiTeamDeactivate();
  assert.equal(observed.at(-1)[0], false, 'deactivation pushes live page state');
  after.context.Kiwi.handlers['nav-equipe']();
  assert.equal(observed.at(-1)[0], true, 'navigation pushes live page state');
  for (const r of [before, after]) {
    r.venue.custom = true;
    r.venue.id = 'scoped';
    r.venue.slug = 'split-test';
    r.context.KiwiVenue.isCustom = () => true;
    r.context.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({
      ok: true, merchant: 'split-test', members: [{ id: 'live-test', status: 'on-duty' }],
    }) });
    r.context.Kiwi.handlers['nav-equipe']();
  }
  // Let both complete transport chains drain before comparing rendered state.
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(within(shape(after.root.innerHTML), shape(withPermissions(before.root.innerHTML, lang))), { actions: [], words: [] }, 'live roster: nothing new beyond the old rendering ' + lang);
  assert.equal(observed.at(-1)[1].merchant, 'split-test', 'poll pushes replacement live roster');
  after.context.Kiwi.handlers['kt-delete-member'](null, 'absent');

}
console.log('✓ team split: byte-exact sections, load order, public API, FR/EN/AR roster and profile dialogs, live page state');
