/* Closed module interfaces: registration is inert; sibling state is private. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = file => fs.readFileSync(file, 'utf8');
const map = JSON.parse(read('tools/fixtures/menu-catalog/split.json'));
export function checkBoundary(source, part) {
  const reads = [...new Set([...source.matchAll(/window\.([\w$]+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(reads, part.reads, part.file + ': undeclared window capability');
  assert.doesNotMatch(source, /\bwindow\b(?!\.)/, 'window capabilities cannot be aliased');
  assert.doesNotMatch(source, /\b(?:window|globalThis|self)\s*\[/, 'computed global access is not an interface');
  assert.doesNotMatch(source, /\b(?:globalThis|self)\./, 'alternate global access is not an interface');
  assert.equal((source.match(/window\.KiwiMenuCatalogParts/g) || []).length, 2, 'registry is registration only, never sibling lookup');
  assert.deepEqual([...source.matchAll(/\bparts\.([\w$]+)/g)].map(m => m[1]), [part.name], 'factory can register only its own slot');
  assert.equal((source.match(/\bparts\b/g) || []).length, 2, 'registry cannot be captured or aliased by a factory');
  const win = {};
  vm.runInNewContext(source, { window: win });
  assert.deepEqual(Object.keys(win), ['KiwiMenuCatalogParts']);
  assert.deepEqual(Object.keys(win.KiwiMenuCatalogParts), [part.name]);
  assert.equal(typeof win.KiwiMenuCatalogParts[part.name], 'function');
}
for (const part of map.parts) {
  const source = read(part.file);
  checkBoundary(source, part);
  assert.throws(() => checkBoundary(source + '\nwindow.__siblingPrivateState;', part), /undeclared window capability/);
  assert.throws(() => checkBoundary(source + '\nwindow.KiwiMenuCatalogParts.sibling;', part), /registry/);
  assert.throws(() => checkBoundary(source + '\nconst siblingWindow = window;', part), /cannot be aliased/);
  assert.throws(() => checkBoundary(source.replace('    return {', '    parts.sibling.privateState;\n    return {'), part), /own slot/);
}
/* State privacy, run rather than read: the real parts and the real assets/menu-catalog.js wiring load
 * in a fake window. Each factory the dashboard calls records which context keys it reads and what it
 * returns; a probe at the top of every sibling factory asks whether the state owner's private
 * bindings (clouds, applyingServer, syncTimer) are reachable from there. Mutation witnesses below
 * prove each check goes red when the state leaks. */
const PRIVATE = ['clouds', 'applyingServer', 'syncTimer'];
function runCatalog(edit = (part, src) => src) {
  const memo = { cats: [], items: [] };
  const store = { get: () => memo, set() {}, update() {}, subscribe() {}, isEmpty: () => false, loadExample() {} };
  const w = { console, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, KiwiStore: { define: () => store }, Kiwi: {},
    document: { readyState: 'loading', documentElement: { getAttribute: () => 'fr' }, addEventListener() {}, getElementById: () => null }, addEventListener() {} };
  w.window = w;
  const seen = {}, probes = {};
  w.__probe = (name, ...types) => { probes[name] = types; };
  const ctx = vm.createContext(w);
  for (const part of map.parts) {
    let src = edit(part, read(part.file));
    if (part.name !== 'state') src = src.replace(/(parts\.\w+ = function \([^)]*\) \{\n)/, `$1    window.__probe(${JSON.stringify(part.name)}, ${PRIVATE.map(n => `typeof ${n}`).join(', ')});\n`);
    vm.runInContext(src, ctx, { filename: part.file });
  }
  for (const [name, factory] of Object.entries(w.KiwiMenuCatalogParts)) {
    w.KiwiMenuCatalogParts[name] = function (context) {
      const reads = new Set();
      const out = factory(new Proxy(context, { get(t, k) { if (typeof k === 'string') reads.add(k); return t[k]; } }));
      (seen[name] ||= []).push({ reads: [...reads], returns: Object.keys(out || {}) });
      return out;
    };
  }
  vm.runInContext(read('assets/menu-catalog.js'), ctx, { filename: 'assets/menu-catalog.js' });
  /* The factories the dashboard builds later, on first render: called once with their declared keys. */
  for (const part of map.parts) if (!seen[part.name]) w.KiwiMenuCatalogParts[part.name](Object.fromEntries(part.dependencies.map(k => [k, () => {}])));
  return { seen, probes };
}
function holdsPrivacy({ seen, probes }) {
  const byName = Object.fromEntries(map.parts.map(p => [p.name, p]));
  for (const call of seen.state || []) for (const n of PRIVATE) assert.ok(!call.returns.includes(n), 'state hands out ' + n);
  assert.ok((seen.state || []).length, 'the dashboard built its state');
  for (const [name, calls] of Object.entries(seen)) for (const call of calls) {
    const undeclared = call.reads.filter(k => !byName[name].dependencies.includes(k));
    assert.deepEqual(undeclared, [], name + ' reads an undeclared context key');
  }
  for (const [name, types] of Object.entries(probes)) assert.deepEqual(types, PRIVATE.map(() => 'undefined'), name + ' can reach the state owner’s private bindings');
}
const real = runCatalog();
holdsPrivacy(real);
/* Every factory was built, and every sibling was probed. */
assert.deepEqual({ built: Object.keys(real.seen).sort(), probed: Object.keys(real.probes).sort() },
  { built: map.parts.map(p => p.name).sort(), probed: map.parts.filter(p => p.name !== 'state').map(p => p.name).sort() }, 'every factory was built and every sibling probed');
const witness = (label, edit, pattern) => assert.throws(() => holdsPrivacy(runCatalog(edit)), pattern, 'witness: ' + label);
witness('state returns its timer', (p, src) => p.name === 'state' ? src.replace('return { store, catById,', 'return { syncTimer, store, catById,') : src, /state hands out syncTimer/);
witness('state parks its cloud cache on the window', (p, src) => p.name === 'state' ? src.replace('  const clouds = Object.create(null);', '  const clouds = window.clouds = Object.create(null);') : src, /can reach the state owner/);
witness('the editor asks the dashboard for the publish queue', (p, src) => p.name === 'item_editor' ? src.replace("    const { store, tr,", "    const { pendingPublishes, store, tr,") : src, /item_editor reads an undeclared context key/);
console.log('✓ menu boundaries: declared window capabilities, inert factories, closed registry, private revision/timer state proven at run time (each factory built by the real wiring, scope probes, declared context reads); negative probes and three leak witnesses rejected');
