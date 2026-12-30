// The bars of the living sky when the period changes (assets/sky/graph-draw.js): nobody vanishes, nobody
// appears, nobody jumps. The real drawing runs here on a hand-turned clock, and what is checked is what it
// paints: every bar of every picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const self = { document: {} };
vm.runInNewContext(fs.readFileSync(new URL('../assets/sky/graph-draw.js', import.meta.url), 'utf8'), { self, Math, Map, Set, Object, Array, String });
const W = 1200, H = 230, day = (i) => `d${i}`, value = (i) => 3000 + (i * 7919) % 3300;
const month = { a: Array.from({ length: 30 }, (_, i) => value(i)), keys: Array.from({ length: 30 }, (_, i) => day(i)) };
const week = { a: month.a.slice(-7), keys: month.keys.slice(-7) };
const hours = { a: [0, 4, 140, 12, 9, 60, 210, 88, 66, 44, 0, 22, 130, 0, 0], now: 12, keys: Array.from({ length: 15 }, (_, i) => `h${7 + i}`) };

/* a stage: the bars at rest on the first period, then the pictures that follow a change */
function stage(first, { calm = false, rtl = false } = {}) {
  let box = [], shown = [], clock = 1000; const queue = [];
  const g = { path: [], beginPath() { this.path = []; }, moveTo(x, y) { this.path.push([x, y]); }, bezierCurveTo(a, b, c, d, x, y) { this.path.push([x, y]); }, lineTo(x, y) { this.path.push([x, y]); }, arc() {}, closePath() {}, setTransform() {}, clearRect() {}, translate() {}, createLinearGradient: () => ({ addColorStop() {} }),
    roundRect(x, y, w, h) { this.path.push([x, y], [x + w, y + h], [x, y + h]); },
    fill() { if (this.globalCompositeOperation === 'destination-out' || !this.path.length) return; const X = this.path.map((p) => p[0]), Y = this.path.map((p) => p[1]), low = Math.max(...Y), foot = this.path.filter((p) => p[1] > low - 12).map((p) => p[0]); box.push({ x: Math.min(...foot), z: Math.max(...foot), y: Math.min(...Y), a: this.globalAlpha }); } };
  const graph = self.KiwiSkyDraw.make({ getContext: () => g }, (f) => queue.push(f));
  const step = () => { clock += 1000 / 60; box = []; queue.splice(0).forEach((f) => f(clock)); if (box.length) shown = box; return shown; };
  const rest = () => { for (let i = 0; i < 400 && graph.state().run; i++) step(); assert.equal(graph.state().run, false, 'they come to rest'); return shown; };
  graph.size(W, H, 1); graph.look({ calm, rtl }); graph.set(first); rest();
  return { graph, step, rest };
}
const mid = (b) => (b.x + b.z) / 2, ink = (L) => L.filter((b) => b.a > .9);
/* the ground they cover together, by strips of ten: what the eye calls « the same picture » */
const cover = (L) => Array.from({ length: W / 10 }, (_, i) => Math.max(0, ...L.filter((b) => b.x < i * 10 + 9 && b.z > i * 10 + 1).map((b) => H - b.y)));
const gap = (a, b) => cover(a).reduce((s, v, i, A) => s + Math.abs(v - cover(b)[i]), 0) / (W / 10) / H;

test('from thirty days to seven, the thirty are still there in the first pictures', () => {
  const s = stage(month), was = ink(s.step().length ? s.step() : []); s.graph.set(week, { turn: true }); const now = ink(s.step());
  assert.equal(now.length, 30); assert.ok(now.every((b) => b.z - b.x < 45), 'none has turned into a wide block'); if (was.length) assert.ok(gap(was, now) < .03);
});
test('the bar of a day is the same bar before and after', () => {
  const s = stage(month), from = s.graph.state().cols.slice(-7); s.graph.set(week, { turn: true }); s.step(); const to = s.graph.state().cols;
  to.forEach((k, i) => { assert.equal(k.key, day(23 + i)); assert.ok(Math.abs(k.x - from[i].x) < 20, `day ${i} starts from where it was`); });
});
for (const [name, a, b] of [['thirty to seven', month, week], ['seven to thirty', week, month], ['thirty to the hours', month, hours], ['the hours to seven', hours, week]]) test(`no jump between two pictures: ${name}`, () => {
  const s = stage(a); s.graph.set(b, { turn: true }); let was = ink(s.step()), worst = 0; for (let i = 0; i < 120 && s.graph.state().run; i++) { const now = ink(s.step()); worst = Math.max(worst, gap(was, now)); was = now; }
  assert.ok(worst < .24, `the picture changes little by little (${worst.toFixed(3)})`);
});
test('they arrive exactly where the period says, and only as many as it has', () => {
  for (const [a, b] of [[month, week], [week, month], [hours, month], [month, hours]]) {
    const s = stage(a); s.graph.set(b, { turn: true }); s.rest(); const { cols, more } = s.graph.state(), L = self.KiwiSkyDraw.layout(b, W, H, false).cols;
    assert.equal(more, 0); assert.equal(cols.length, b.a.length); L.forEach((c, i) => { assert.ok(Math.abs(cols[i].x - c.x) < .01 && Math.abs(cols[i].w - c.w) < .01 && Math.abs(cols[i].t - c.t) < .01, `bar ${i}`); });
  }
});
test('the ones that come out were behind another one', () => {
  const s = stage(week), old = s.graph.state().cols; s.graph.set(month, { turn: true }); const born = s.graph.state().cols.slice(0, 23);
  born.forEach((k) => assert.ok(old.some((o) => k.x >= o.x - .1 && k.x + k.w <= o.x + o.w + .1 && k.t <= o.t + .1)));
});
test('changing one’s mind half way turns them round, without a jump', () => {
  const s = stage(month); s.graph.set(week, { turn: true }); let was; for (let i = 0; i < 11; i++) was = ink(s.step()); s.graph.set(month, { turn: true }); assert.ok(gap(was, ink(s.step())) < .12); s.rest(); assert.equal(s.graph.state().cols.length, 30); assert.equal(s.graph.state().more, 0);
});
test('a chart that changes size on the way does not cut the walk short', () => {
  const s = stage(month); s.graph.set(hours, { turn: true }); for (let i = 0; i < 5; i++) s.step(); s.graph.size(W, H - 30, 1); s.step(); assert.equal(s.graph.state().run, true); assert.ok(s.graph.state().more > 0, 'they are still on their way'); s.rest();
  self.KiwiSkyDraw.layout(hours, W, H - 30, false).cols.forEach((c, i) => assert.ok(Math.abs(s.graph.state().cols[i].t - c.t) < .01));
});
test('new figures for the same days move nobody', () => {
  const s = stage(month); s.graph.set({ ...month, a: month.a.map((v) => v + 40) }, {}); assert.equal(s.graph.state().more, 0); const at = s.graph.state().cols.map((k) => k.x); s.step(); s.graph.state().cols.forEach((k, i) => assert.ok(Math.abs(k.x - at[i]) < .01));
});
test('read from the right, the same days walk the other way', () => {
  const s = stage(month, { rtl: true }); s.graph.set(week, { turn: true }); s.rest(); const { cols } = s.graph.state(); assert.ok(cols[0].x > cols[6].x); assert.equal(cols[6].key, day(29));
});
test('without movement, the new period is there at once', () => {
  const s = stage(month, { calm: true }); s.graph.set(week, { turn: true }); s.step(); const { cols, more } = s.graph.state(); assert.equal(more, 0); assert.equal(cols.length, 7); self.KiwiSkyDraw.layout(week, W, H, false).cols.forEach((c, i) => assert.ok(Math.abs(cols[i].x - c.x) < .01));
});
test('the hand that goes by bends them, and they stand up again', () => {
  const s = stage(month); s.graph.hot(12, 70, 0); s.step(); s.graph.hot(13, 70, 1); s.step(); s.graph.hot(-1); s.rest(); const L = self.KiwiSkyDraw.layout(month, W, H, false).cols; s.graph.state().cols.forEach((k, i) => assert.ok(Math.abs(k.x - L[i].x) < .01));
});
