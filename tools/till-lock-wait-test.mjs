/* The paired till's first paint (kiwi-caisse.html, « till-lock-wait »): the page
 * stays unseen until its lock or pairing screen is up, 8 s at most. A paired
 * till that unlocks itself in the frame its lock appears never shows that lock
 * to the wait loop; it stayed blank for the full 8 s while already open
 * (close-followup red one run in eight, 10 déc. 2026). Runs the real inline
 * script against a stub page, frame by frame. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync('kiwi-caisse.html', 'utf8');
const m = html.match(/try \{\s*var lockWait = [\s\S]*?\n\s*\} catch \(e\) \{\}/);
assert.ok(m, 'the lock-wait block is found in kiwi-caisse.html');

function run({ paired = true, frames = [] } = {}) {
  let now = 0, raf = null;
  const head = [], ids = new Map(), cls = new Set();
  const style = (el) => ({ display: el.display });
  const document = {
    head: { appendChild: (e) => { head.push(e); ids.set(e.id, e); } },
    body: { classList: { contains: (c) => cls.has(c) } },
    createElement: () => ({ id: '', textContent: '', remove() { head.splice(head.indexOf(this), 1); ids.delete(this.id); } }),
    getElementById: (id) => ids.get(id) || null,
  };
  const ctx = {
    document, localStorage: { getItem: (k) => (k === 'kiwiPaired' && paired ? '1' : null) },
    getComputedStyle: style, requestAnimationFrame: (f) => { raf = f; },
    Date: { now: () => now },
  };
  vm.runInNewContext(m[0], ctx);
  const shown = () => !ids.has('till-lock-wait');
  let frame = 0;
  while (!shown() && frame < 1000 && raf) {
    now += 16; frame += 1;
    const f = frames[frame]; if (f) f({ ids, cls });
    const step = raf; raf = null; step();
  }
  return { shown: shown(), ms: now, waited: paired };
}

let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ✓ ' + name); };

ok('an unpaired page is never hidden', () => {
  const r = run({ paired: false });
  assert.equal(r.shown, true);
  assert.equal(r.ms, 0);
});
ok('a paired till shows as soon as its lock screen is up', () => {
  const r = run({ frames: { 5: ({ ids }) => ids.set('cp-pin-screen', { display: 'flex' }) } });
  assert.equal(r.shown, true);
  assert.ok(r.ms <= 6 * 16, `shown after ${r.ms} ms`);
});
ok('a paired till that unlocks itself without its lock ever painted shows at once, not after 8 s', () => {
  const r = run({ frames: { 3: ({ cls }) => cls.add('is-unlocked') } });
  assert.equal(r.shown, true);
  assert.ok(r.ms < 200, `the till stayed unseen ${r.ms} ms after it was open`);
});
ok('nothing comes up: the 8 s cap still shows the page', () => {
  const r = run();
  assert.equal(r.shown, true);
  assert.ok(r.ms > 7900 && r.ms < 8100, `cap at ${r.ms} ms`);
});
console.log(`till-lock-wait: ${pass} passed`);
