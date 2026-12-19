/* The selection lens must come to rest on ONE option. A repaint that asks for
 * the same option while the lens is still stretching used to cancel the settle,
 * and the box stayed drawn around two or more items of the till's rail. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../assets/kit/lens.js', import.meta.url), 'utf8');

function setup(reducedMotion) {
  let timers = [], seq = 0;
  const el = (y) => ({ offsetLeft: 12, offsetTop: y, offsetWidth: 64, offsetHeight: 56, offsetParent: null, style: { setProperty() {} }, setAttribute() {}, classList: { contains: () => false } });
  const items = [el(8), el(80), el(152), el(224)];
  const track = { isConnected: true, offsetWidth: 88, contains: () => false, insertBefore() {} };
  const lens = el(0);
  const window = {
    document: { createElement: () => el(0) },
    addEventListener() {},
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: reducedMotion }),
    getComputedStyle: () => ({ getPropertyValue: (n) => ({ '--k-dur-4': '310ms', '--k-dur-2': '160ms', '--k-lens-stretch': '115ms' }[n] || '') }),
  };
  vm.runInNewContext(src, {
    window,
    setTimeout: (f) => { timers.push({ id: ++seq, f }); return seq; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
  });
  const L = window.KiwiLens;
  L.attach(track, { lens, manual: true, axis: 'y', items: () => items });
  return {
    lens,
    move: (i, o) => L.move(track, i, o),
    run: () => { while (timers.length) timers.shift().f(); },
    box: () => lens.style.transform + ' ' + lens.style.height + ' ' + lens.style.opacity,
  };
}

const on = (y) => `translate(12px,${y}px) 56px 1`;
for (const reduced of [false, true]) {
  const name = reduced ? 'reduced motion' : 'normal motion';
  const t = setup(reduced);
  t.move(1, { phase: 'instant' });
  assert.equal(t.box(), on(80), name + ': lands in place');
  t.move(0); t.run();
  assert.equal(t.box(), on(8), name + ': settles on the new option');
  t.move(3); t.move(3, {}); t.move(3, {}); t.run();
  assert.equal(t.box(), on(224), name + ': a repaint during the move still ends on one option');
  t.move(0); t.move(2); t.run();
  assert.equal(t.box(), on(152), name + ': a second tap during the move wins');
  t.move(1); t.move(-1); t.run();
  assert.equal(t.lens.style.opacity, '0', name + ': no selection hides the lens, and nothing brings it back');
}
console.log('kit lens: 10 checks passed');
