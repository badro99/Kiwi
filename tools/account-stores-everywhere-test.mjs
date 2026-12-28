#!/usr/bin/env node
/* account-stores-everywhere-test · every shop of the account, on every device.
 * Browse, 24 Dec 2026: Sweet Browse was opened on another device; the counter
 * tablet already knew Browse, so its switcher never listed the second shop.
 * Runs the real adoptServerStores() and createVenue() of assets/venues.js.
 * On the real dashboard: account-stores-everywhere-browser-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../assets/venues.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, 'found: ' + from); return src.slice(a, b); };
const code = [
  cut("  const CUSTOM_KEY = 'kiwiCustomVenues';", '  /* A new établissement waits for Kiwi'),
  cut('  function createVenue(cfg)', '  /* Patch an existing custom venue'),
  cut('  function adoptServerStores(list)', '  function setVenue(id)'),
].join('\n');

/* One device: what it has on disk, and the shop it is standing in. */
function device(saved = [], current = 'own', real = true) {
  const disk = new Map([['kiwiCustomVenues', JSON.stringify(saved)]]);
  const box = {
    console, Promise, Date, JSON, Set,
    localStorage: { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => disk.set(k, String(v)) },
    window: { KiwiConfig: { newStore: async () => true } },
    log: { picked: [], full: 0, switcher: 0 },
  };
  vm.runInNewContext(`
    const VENUES = {}; let currentVenue = ${JSON.stringify(current)}; let currentPlan = '';
    const SUBTYPE_BASE = { restaurant: 'restaurant', cafe: 'restaurant', boutique: 'boutique' }, TYPE_BASES = ['restaurant', 'boutique', 'spa', 'hotel'];
    const isRealMerchant = () => ${real};
    const setVenue = (id) => { currentVenue = id; log.picked.push(id); };
    const renderAll = () => { log.full += 1; }, renderLocSwitch = () => {}, renderDropdown = () => { log.switcher += 1; };
    ${code}
    loadCustomVenues();
    api = { adoptServerStores, createVenue, VENUES, current: () => currentVenue, markScoped: () => { VENUES.scoped = { id: 'scoped', name: 'Client', slug: 'client', custom: true }; customIds.add('scoped'); } };`, box);
  return { ...box.api, log: box.log, disk,
    slugs: () => JSON.parse(disk.get('kiwiCustomVenues')).map((v) => v.slug), saved: () => JSON.parse(disk.get('kiwiCustomVenues')) };
}
const ok = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
const same = (a, b, msg) => { assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg); console.log('  ✓ ' + msg); };
const BROWSE = { id: 'vabc', slug: 'browse', name: 'Browse', location: '', type: 'restaurant', subtype: 'restaurant', custom: true, goal: 4200, hours: '8h-23h' };
const SERVER = [{ merchant: 'browse', name: 'Browse', type: 'restaurant', city: '', pending: false }, { merchant: 'sweet-browse', name: 'Sweet Browse', type: 'restaurant', city: 'Casablanca', pending: false }];

{
  const d = device([BROWSE], 'vabc');
  ok(d.adoptServerStores(SERVER) === true, 'a tablet that knows Browse learns Sweet Browse');
  same(d.slugs(), ['browse', 'sweet-browse'], 'both are on disk, once each');
  same(d.saved()[0], BROWSE, 'Browse is untouched, its goal and hours included');
  ok(d.current() === 'vabc' && !d.log.picked.length, 'the shop on screen does not change');
  ok(d.log.switcher === 1 && d.log.full === 0, 'only the switcher is redrawn, not the page being used');
  ok(d.adoptServerStores(SERVER) === false && d.slugs().length === 2 && d.log.switcher === 1, 'the next load adds nothing and redraws nothing');
}
{
  const d = device([]);
  ok(d.adoptServerStores(SERVER) === true && d.slugs().length === 2 && d.current() === 'v-browse', 'an empty browser still gets every shop and lands in the first');
}
{
  const d = device([BROWSE], 'vabc');
  ok(d.adoptServerStores([SERVER[0]]) === false && d.adoptServerStores([]) === false && d.adoptServerStores(null) === false, 'one shop, or no answer: nothing changes');
  same(d.slugs(), ['browse'], 'a shop deleted on the server is not in its list, so it never comes back');
}
{
  const { slug, ...old } = BROWSE;
  const d = device([old], 'vabc');
  d.adoptServerStores(SERVER);
  same(d.slugs(), ['browse', 'sweet-browse'], 'a shop saved before slugs existed is recognised, not doubled');
}
{
  const d = device([{ ...BROWSE, id: 'vcaf', slug: 'cafe-amira', name: 'Amira Café' }], 'vcaf');
  ok(d.adoptServerStores([{ merchant: 'amira-cafe', name: 'Amira Cafe', type: 'cafe', city: '' }]) === false, 'the same shop under an older slug does not get a twin');
}
{
  const d = device([BROWSE], 'vabc');
  d.disk.set('kiwiCustomVenues', JSON.stringify([BROWSE, { ...BROWSE, id: 'vnew', slug: 'third', name: 'Third' }]));
  d.adoptServerStores([...SERVER, { merchant: 'third', name: 'Third', type: 'restaurant', city: '' }]);
  same(d.saved().map((v) => v.id), ['vabc', 'vnew', 'v-sweet-browse'], 'a shop another tab just created keeps its id and is not lost');
}
{
  const d = device([BROWSE], 'vabc');
  d.adoptServerStores(SERVER);
  const id = await d.createVenue({ name: 'Sweet Browse', type: 'restaurant', goal: 900 });
  ok(id === 'v-sweet-browse' && d.slugs().length === 2 && d.VENUES[id].goal === 900, 'listed by the server before its creation returned: one shop, with the owner’s answers');
  const other = await d.createVenue({ name: 'Nouveau', type: 'boutique' });
  ok(/^v[a-z0-9]+$/.test(other) && d.slugs().length === 3, 'a really new shop is created as before');
}
/* 28 Dec 2026: browser data cleared, login cookie kept. The page had opened on the
 * demo id before /api/me answered, and stayed on an empty placeholder. */
for (const left of ['cafeAtlas', 'fusion']) {
  const d = device([], left);
  d.adoptServerStores(SERVER);
  ok(d.current() === 'v-browse' && d.log.picked.length === 1, `cleared browser left on « ${left} »: the owner lands in a real shop`);
}
{
  const d = device([], 'cafeAtlas', false);
  d.adoptServerStores(SERVER);
  ok(d.current() === 'cafeAtlas' && !d.log.picked.length, 'the demo stays on the demo shop');
}
{
  const d = device([], 'scoped');
  d.markScoped();
  d.adoptServerStores(SERVER);
  ok(d.current() === 'scoped' && !d.log.picked.length, 'a God mode view stays on the client it was opened for');
}
console.log('account-stores-everywhere · ok');
