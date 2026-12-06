#!/usr/bin/env node
/* Kiwi · onboarding-sequence-properties-test.mjs · onboarding#1.
 *
 * onboarding-alignment-properties-test.mjs runs the recap functions on generated
 * answers. This one runs the create/activation sequence itself
 * (assets/onboarding-data.js submit): server creation, then a dozen local
 * writes, the venue switch, the team import, and the draft removal. The
 * browser can die between any two of them. fast-check draws the answers; every
 * durable operation is recorded in order; for EVERY prefix of that order the
 * disk a reload would find is rebuilt and checked:
 *
 *   · the completion flag (kiwiOnboarded) is never on disk without a
 *     server-confirmed creation;
 *   · no staff code is ever persisted, in the flags, in kiwiPins (retired) or
 *     in the draft;
 *   · the draft is removed last but for the creation identity, so a death
 *     anywhere before it leaves a draft the wizard resumes from, with the typed
 *     answers (never the codes), and the identity its retry presents;
 *   · a refused or failed creation leaves the disk as it was, except the
 *     creation's identity (no code in it), written before the request;
 *   · r22 onboarding#B0, with the REAL assets/venues.js on the same disk and a
 *     server whose claim is idempotent for its account (functions/api/config.js):
 *     a death anywhere after the server accepted the creation (its answer lost,
 *     or the local writes cut short), then a retry from the resumed draft,
 *     RECOVERS the venue made under that identity: one server store, one local
 *     venue, the same id, setup completed. It used to be refused (the one-venue
 *     plan gate counted the venue it had just made) or made twice.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import data from '../assets/onboarding-data.js';
import coreTestSource from './core-test-source.cjs';

const fc = createRequire(new URL('../app/package.json', import.meta.url))('fast-check');
const RUNS = Number(process.env.KIWI_PROPERTY_RUNS) || 150;
const TYPES = ['boutique', 'restaurant', 'spa', 'hotel'], GOALS = ['sales', 'stock', 'time'];
const tr = (o) => o.fr;

const answers = fc.record({
  ownerName: fc.stringMatching(/^[A-Za-z]{1,12}$/), bizName: fc.stringMatching(/^[A-Za-z][A-Za-z ]{1,20}$/), city: fc.constantFrom('', 'Rabat', 'Fès'),
  typeId: fc.constantFrom(...TYPES), venueCount: fc.integer({ min: 1, max: 5 }), teamGiven: fc.boolean(), teamSize: fc.integer({ min: 1, max: 12 }),
  goals: fc.subarray(GOALS), dailyGoal: fc.constantFrom('', '1500', '2000,50'),
  pins: fc.array(fc.record({ role: fc.constantFrom('owner', 'manager', 'staff'), name: fc.stringMatching(/^[A-Za-z]{0,8}$/), code: fc.stringMatching(/^[1-9]{4}$/) }), { minLength: 1, maxLength: 4 }),
});

/* A server that owns the venue list: a second creation under the same business name is refused (409). */
function server() {
  const venues = new Map();
  return { venues, createVenue: async (cfg) => {
    const slug = cfg.name.trim().toLowerCase().replace(/\s+/g, '-');
    if (venues.has(slug)) throw Object.assign(new Error('conflict'), { status: 409 });
    venues.set(slug, cfg); return 'v-' + slug;
  } };
}

async function runSubmit(S, disk, srv, { failCreate = false } = {}) {
  const ops = [], t = { id: S.typeId, base: S.typeId };
  const storage = {
    get: (k) => disk.get(k),
    set(k, v) { ops.push(['set', k, String(v)]); disk.set(k, String(v)); return true; },
    del(k) { ops.push(['del', k]); disk.delete(k); },
  };
  const venueApi = {
    createVenue: async (cfg) => { if (failCreate) throw Object.assign(new Error('offline'), { status: 0 }); const id = await srv.createVenue(cfg); ops.push(['ack', id]); return id; },
    setVenue: (id) => ops.push(['setVenue', id]),
    getCurrentVenueData: () => ({ id: 'cur' }),
  };
  const teamApi = { importMembers: () => ops.push(['team']) };
  let vid = null, error = null;
  try { vid = await data.submit({ S, t, goal: 0, tr, storage, venueApi, teamApi }); } catch (e) { error = e; }
  return { ops, vid, error };
}
const draftStorage = (disk) => ({ get: (k) => disk.get(k), set: (k, v) => { disk.set(k, String(v)); return true; }, del: (k) => disk.delete(k) });
const mk = (a) => ({ step: 6, pinsFitFor: undefined, ...a, pins: a.pins.map((p) => ({ ...p })) });
const codesOf = (S) => S.pins.map((p) => p.code).filter((c) => /^\d{4}$/.test(c));

await fc.assert(fc.asyncProperty(answers, async (a) => {
  const S = mk(a);
  /* the wizard saved its draft on the way (the real draft object, the real disk) */
  const disk = new Map(), draft = data.createDraft(draftStorage(disk), TYPES, GOALS);
  assert.equal(draft.save(S), true);
  const base = new Map(disk);
  const srv = server();
  const { ops, vid } = await runSubmit(S, disk, srv);
  assert.ok(vid, 'a healthy sequence completes');
  const ackAt = ops.findIndex((o) => o[0] === 'ack'), delDraft = ops.findIndex((o) => o[0] === 'del' && o[1] === 'kiwiOnboardingDraft:v1');
  assert.ok(ackAt >= 0 && delDraft === ops.length - 2, 'the draft is removed after every write but one, after the server ack');
  assert.deepEqual(ops[ops.length - 1], ['del', 'kiwiOnboardingCreation:v1'], 'the creation identity goes last: while a draft can be resumed, its retry still presents it');
  assert.ok(ackAt < ops.findIndex((o) => o[0] === 'set' && o[1] === 'kiwiOnboarded'), 'completion is written after the server ack');

  for (let k = 0; k <= ops.length; k++) {
    /* the disk a reload finds if the browser died after k operations */
    const crash = new Map(base);
    for (const op of ops.slice(0, k)) { if (op[0] === 'set') crash.set(op[1], op[2]); else if (op[0] === 'del') crash.delete(op[1]); }
    const acked = ops.slice(0, k).some((o) => o[0] === 'ack');
    if (crash.has('kiwiOnboarded')) assert.ok(acked, `kiwiOnboarded on disk at crash point ${k} without a server-confirmed creation`);
    for (const [key, value] of crash) for (const code of codesOf(S)) assert.ok(!new RegExp('(?<!\\d)' + code + '(?!\\d)').test(value), `a staff code reached ${key} at crash point ${k}`);
    assert.ok(!crash.has('kiwiPins'), 'kiwiPins is never written');
    if (k < delDraft + 1) {
      assert.ok(crash.has('kiwiOnboardingDraft:v1'), `the draft survives a death at point ${k}`);
      const resumed = { }, d2 = data.createDraft(draftStorage(crash), TYPES, GOALS); d2.load(resumed);
      assert.equal(resumed.bizName, S.bizName.slice(0, 60), 'the resumed draft carries the typed business name');
      assert.ok(resumed.pins.every((p) => p.code === ''), 'and no code');
    }
  }
  /* a creation that fails (offline) leaves the disk untouched and the draft in place */
  const d2 = new Map(base), failed = await runSubmit(mk(a), d2, server(), { failCreate: true });
  assert.equal(failed.vid, null);
  const left = new Map(d2); left.delete('kiwiOnboardingCreation:v1');
  assert.equal(JSON.stringify([...left]), JSON.stringify([...base]), 'a failed creation writes nothing but its identity');
  assert.ok(d2.has('kiwiOnboardingCreation:v1') && codesOf(S).every((c) => !d2.get('kiwiOnboardingCreation:v1').includes(c)), 'the identity is kept for a retry, with no code');
}), { numRuns: RUNS });

/* ── r22 onboarding#B0 · recovery with the real venue module ────────────────
   One disk for both: the wizard's storage and the localStorage that
   assets/venues.js reads at load and writes at commit. The server keeps one
   store per slug and accepts its own account's repeated claim (claimStore).
   The plan is Basic (one venue), as for most new merchants. */
const VENUES_SCRIPT = new vm.Script(coreTestSource.readFileSync(new URL('../assets/venues.js', import.meta.url), 'utf8'));
function venueModule(disk, ops, server, bizName) {
  const storage = { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => { ops.push(['set', k, String(v)]); disk.set(k, String(v)); }, removeItem: (k) => { ops.push(['del', k]); disk.delete(k); } };
  const node = () => ({ classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, style: {}, dataset: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const document = { readyState: 'complete', body: node(), documentElement: node(), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: node, dispatchEvent() {} };
  const window = { document, localStorage: storage, location: { pathname: '/offline', search: '', hostname: 'localhost' }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  window.window = window;
  VENUES_SCRIPT.runInNewContext({ window, document, localStorage: storage, location: window.location, console, Date, Math, JSON, Map, Set, Promise, Array, Object, String, Number, RegExp, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } }, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {} });
  window.KiwiMe = { business: bizName };
  window.KiwiConfig = { plan: 'basic', planExplicit: true, newStore: async (opts) => {
    const slug = opts.name.trim().toLowerCase();
    ops.push(['server', slug]);
    if (!server.has(slug)) server.set(slug, 'account-1');
    return true;
  } };
  return window.KiwiVenue;
}
async function realSubmit(S, disk, ops, server) {
  const storage = { get: (k) => (disk.has(k) ? disk.get(k) : null), set: (k, v) => { ops.push(['set', k, String(v)]); disk.set(k, String(v)); return true; }, del: (k) => { ops.push(['del', k]); disk.delete(k); } };
  const venueApi = venueModule(disk, ops, server, S.bizName);
  const teamApi = { importMembers: () => {} };
  try { return { vid: await data.submit({ S, t: { id: S.typeId, base: S.typeId }, goal: 0, tr, storage, venueApi, teamApi }) }; }
  catch (error) { return { vid: null, error }; }
}
const localVenues = (disk) => JSON.parse(disk.get('kiwiCustomVenues') || '[]');
const RECOVERY_RUNS = Math.max(5, Math.round(RUNS / 6));
let points = 0;
await fc.assert(fc.asyncProperty(answers, async (a) => {
  const S = mk(a), disk = new Map(), draft = data.createDraft(draftStorage(disk), TYPES, GOALS);
  assert.equal(draft.save(S), true);
  const base = new Map(disk), server = new Map(), ops = [];
  const first = await realSubmit(S, disk, ops, server);
  assert.ok(first.vid && !first.error, 'a healthy creation completes with the real venue module: ' + (first.error && first.error.message));
  assert.equal(localVenues(disk).length, 1);
  const accepted = ops.findIndex((o) => o[0] === 'server');
  for (let k = accepted + 1; k < ops.length; k++) {
    /* the page died after k operations: the server has the store, the rest is cut short */
    const crash = new Map(base);
    for (const op of ops.slice(0, k)) { if (op[0] === 'set') crash.set(op[1], op[2]); else if (op[0] === 'del') crash.delete(op[1]); }
    const committed = localVenues(crash).length === 1;
    const r = await realSubmit(mk(a), crash, [], server);
    points++;
    assert.ok(!r.error && r.vid, `point ${k}: the retry recovers instead of failing (${r.error && (r.error.code || r.error.message)})`);
    assert.equal(server.size, 1, `point ${k}: one store on the server`);
    assert.equal(localVenues(crash).length, 1, `point ${k}: one local venue, never two`);
    assert.equal(localVenues(crash)[0].id, r.vid, `point ${k}: the retry lands on that venue`);
    if (committed) assert.equal(r.vid, first.vid, `point ${k}: the venue made under the first creation comes back`);
    assert.equal(crash.get('kiwiOnboarded'), '1', `point ${k}: setup completes`);
    assert.ok(!crash.has('kiwiOnboardingDraft:v1') && !crash.has('kiwiOnboardingCreation:v1'), `point ${k}: draft and identity are cleared at the end`);
    for (const [key, value] of crash) for (const code of codesOf(S)) assert.ok(!new RegExp('(?<!\\d)' + code + '(?!\\d)').test(value), `a staff code reached ${key} after the retry`);
  }
}), { numRuns: RECOVERY_RUNS });
console.log(`  ✓ onboarding · reprise : ${RECOVERY_RUNS} réponses, ${points} morts après l'accord du serveur, chaque reprise retrouve l'établissement créé (un seul côté serveur, un seul en local, configuration terminée)`);
console.log(`  ✓ onboarding : ${RUNS} réponses tirées, chaque point d'interruption de la séquence de création lit un disque sûr (pas d'activation sans accusé, aucun code, brouillon repris, pas de second établissement)`);
