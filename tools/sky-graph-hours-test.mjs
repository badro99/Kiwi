import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const load = (file, env) => vm.runInNewContext(readFileSync(new URL('../assets/sky/' + file + '.js', import.meta.url), 'utf8'), env, { filename: file });
const hour = 3600000, start = Date.UTC(2026, 1, 13), keys = ['2026-02-13', '2026-02-14'];
const shiftDay = (d, n) => new Date(Date.parse(d) + n * 24 * hour).toISOString().slice(0, 10);
const edge = (d) => Date.parse(d) + (d > keys[0] ? hour : 0);
const days = { dayBounds: (d) => ({ from: edge(d), to: edge(shiftDay(d, 1)) }), shiftDay, today: () => '2026-12-30', businessDay: () => keys[0] };
function home(chart) {
  const events = {}, frames = new Map(), nodes = new Map(), intervals = new Set(), observers = [];
  let frame = 0, on, top, draws = 0, reads = 0;
  const el = () => ({ dataset: {}, hasAttribute: () => true, classList: { contains: () => false, toggle() {}, add() {}, remove() {} }, parentNode: { setAttribute() {}, classList: { add() {}, remove() {} } },
    querySelector: get, querySelectorAll: () => [], addEventListener(k, f) { this[k] = f; },
    style: { setProperty() {} }, parentElement: { style: { setProperty() {} } }, append() {}, prepend(e) { top = e; },
    setAttribute(k, v) { this[k] = v; }, replaceChildren() {}, matches: () => false, getBoundingClientRect: () => ({ width: 100, left: 0 }) });
  function get(s) {
    if (['.topbar .breadcrumb', '.sk-hi', '.vexel-report-btn', '[data-rev-compare-btn]', '.sidebar .loc-switch .meta', '.sidebar .loc-switch .badge span'].includes(s)) return null;
    if (!nodes.has(s)) nodes.set(s, el()); return nodes.get(s);
  }
  const root = el(); root.dataset.sky = 'home'; root.lang = 'en';
  const listen = (k, f) => { events[k] = f; };
  const slices = [], window = {
    KiwiSky: { ground() {}, ripple() {} }, gsap: {}, KiwiDayReport: days,
    KiwiSkyGraph(a, b, input) { on = input; return { hot: -1, draw() { draws++; }, resize() {} }; },
    KiwiDateRange: { home: () => ({ chart }), getDateRange: () => 'personnalise',
      bounds: (r) => !r || r === 'personnalise' ? [start, edge(shiftDay(keys[0], chart.hourly ? 1 : chart.rev.length))] : [start + 90 * 24 * hour, Infinity] },
    KiwiHomeChannels: {
      read() { reads++; return { known: true, list: [{ id: 'dining', label: 'Salle', amount: 80 }] }; },
      slice(id, edges) { slices.push([...edges]); return edges.slice(1).map((_, i) => i === 0 ? 80 : 0); }
    }
  };
  const document = { documentElement: root, querySelector: get, querySelectorAll: () => [], createElement: el, addEventListener: listen };
  load('home', { document, window, performance, Event, addEventListener: listen, dispatchEvent() {}, matchMedia: () => ({ matches: true }),
    MutationObserver: class { constructor(f) { this.f = f; } observe(n, o) { if (n === root) observers.push([this.f, o]); } },
    requestAnimationFrame(f) { frames.set(++frame, f); return frame; }, cancelAnimationFrame(i) { frames.delete(i); },
    setInterval(f) { intervals.add(f); return f; }, clearInterval(f) { intervals.delete(f); }, clearTimeout() {}, setTimeout() {} });
  function flush() { while (frames.size) { const batch = [...frames.values()]; frames.clear(); batch.forEach((f) => f(performance.now())); } }
  flush();
  return { lang(l) { root.lang = l; }, today: (t) => window.KiwiSkyHome.today(t), data: () => window.KiwiSkyHome.data, slices, events, flush, count: () => [reads, draws, intervals.size],
    page(p) { root.dataset.sky = p; for (const [f, o] of observers) if (o.attributeFilter.includes('data-sky')) f([{ attributeName: 'data-sky' }]); },
    click(d) { const b = el(); b.dataset = d; top.click({ target: { closest: () => b } }); flush(); },
    read(i, j = i) { on.read({ i, j, many: i !== j }); return Number(get('.sk-num')['aria-label'].replace(',', '.')); } };
}
const hourly = () => ({ range: 'hier', hourly: true, own: true, rev: [100.10, 79.85, ...Array(23).fill(79.85)], value: 79.85, labels: Array.from({ length: 25 }, (_, i) => i + 'h') });
/* the shop itself has a period before this one: without it, none of its channels has one */
const daily = () => ({ range: 'septJours', rev: [100, -20], labels: keys, dayKeys: keys, value: 80, prevValue: 60 });
test('until the day of the shop turns, the top says the night and its two dates', () => {
  const h = home(hourly()), at = (m, d, hh) => new Date(2026 + (m > 11 ? 1 : 0), m % 12, d, hh, 40).getTime(), was = days.today, say = (l, key, t) => { h.lang(l); days.today = () => key; return h.today(t); };
  try {
    assert.equal(say('fr', '2026-12-30', at(11, 31, 3)), 'Nuit du 30 au 31 décembre'); assert.equal(say('en', '2026-12-30', at(11, 31, 3)), 'Night of 30 to 31 December'); assert.match(say('ar', '2026-12-30', at(11, 31, 3)), /^ليلة 30 إلى 31 \S+$/);
    assert.equal(say('fr', '2026-12-31', at(12, 1, 1)), 'Nuit du 31 décembre au 1 janvier'); assert.equal(say('fr', '2027-01-01', at(12, 2, 1)), 'Nuit du 1er au 2 janvier');
    assert.equal(say('fr', '2026-12-31', at(11, 31, 6)), 'jeudi 31 décembre'); assert.equal(say('en', '2026-12-31', at(11, 31, 6)), 'Thursday 31 December');
    days.today = () => { throw new Error('no books yet'); }; h.lang('fr'); assert.equal(h.today(at(11, 31, 3)), 'jeudi 31 décembre', 'nothing known of the shop: the calendar');
  } finally { days.today = was; }
});
test('8 custom channel uses actual shop days and the preceding calendar days', () => {
  const h = home(daily()); h.click({ sk: 'dining' });
  assert.deepEqual(h.slices[0], [start, start + 25 * hour, start + 49 * hour]);
  assert.deepEqual(h.slices[1], [start - 48 * hour, start - 24 * hour, start]);
});
test('no period before for the shop: none is counted for one of its channels', () => {
  const h = home({ ...daily(), prevValue: null }); h.click({ sk: 'dining' });
  assert.equal(h.slices.length, 1); assert.equal(h.data().prev, null); assert.equal(h.data().b, null);
});
test('8 hourly custom range starts on the selected day', () => {
  const h = home(hourly()); h.click({ sk: 'dining' }); assert.equal(h.slices[0][0], start);
});
test('8 grouped channel bars come from their own receipts', () => {
  const dayKeys = Array.from({ length: 70 }, (_, i) => shiftDay(keys[0], i));
  const h = home({ ...daily(), dayKeys, labels: dayKeys, rev: dayKeys.map(() => 1) }); h.click({ sk: 'dining' });
  assert.equal(h.slices[0]?.[1], edge(dayKeys[7]));
  assert.equal(h.data().a[0], 80);
});
test('9 signed differences, individual and cumulative selections preserve cents', () => {
  const h = home(hourly());
  assert.equal(h.data().a[1], -20.25);
  assert.equal(h.read(1), -20.25); assert.equal(h.read(0, 1), 79.85);
  h.click({ m: 'c' }); assert.equal(h.read(1), 79.85);
});
test('9 refund-only first and last hours survive quiet-hour trimming', () => {
  const h = home({ ...hourly(), rev: [...Array(24).fill(-10), -30], value: -30 });
  assert.equal(h.data().a.length, 25); assert.equal(h.read(0), -10); assert.equal(h.read(24), -20);
});
test('17 leaving cancels pending Home work, returning paints the latest model', () => {
  const chart = daily(), h = home(chart); h.click({ sk: 'dining' });
  const [reads, draws] = h.count();
  h.events['kiwi:home-model'](); h.page('page'); chart.rev[0] = 90;
  h.events['kiwi:home-model'](); h.events['kiwi:history-ready'](); h.flush();
  assert.deepEqual(h.count(), [reads, draws, 0]);
  h.page('home'); h.flush(); assert.equal(h.count()[1], draws + 1);
});

const self = { document: {} }; load('graph-draw', { self });
const draw = self.KiwiSkyDraw;
function paint(d, rounded = true) {
  const boxes = [], frames = [], /* one filling may hold several bars */ g = { path: [], beginPath() { this.path = []; }, setTransform() {}, clearRect() {}, translate() {},
    fill() { if (this.globalCompositeOperation !== 'destination-out') boxes.push(...this.path); },
    rect(...a) { this.path.push(a); },
    createLinearGradient: () => ({ addColorStop() {} }) };
  if (rounded) g.roundRect = g.rect;
  const graph = draw.make({ getContext: () => g }, (f) => frames.push(f));
  graph.size(300, 180, 1); graph.look({ calm: true }); graph.set(d); frames.shift()(16);
  return boxes;
}
test('6 canvas without roundRect still paints', () => assert.equal(paint({ a: [5] }, false).length, 1));
test('9 signed bars meet at zero, including the comparison and RTL', () => {
  const d = { a: [100, -20], b: [-40, 50] }, [a, b] = draw.layout(d, 300, 180, true).cols;
  assert.ok(a.x > b.x && a.t > a.b && a.b === b.b && b.b > b.t && b.t > 0 && a.gt < a.b);
  const boxes = paint(d); assert.equal(boxes.length, 4);
  assert.ok(Math.abs(boxes[2][1] + boxes[2][3] - boxes[3][1]) < 1e-8);
  assert.ok(Math.abs(boxes[2][3] / boxes[3][3] - 5) < 1e-8);
});
test('9 running total fits intermediate peaks, falls and negative balances', () => {
  const d = { a: [100, -20, -110], mode: 'c' }, [a, b, c] = draw.layout(d, 300, 180).cols;
  assert.ok(a.t <= 180 && b.b === a.t && b.t < b.b && c.b === b.t && c.t >= 0 && c.t < a.b);
  assert.ok(Math.abs((b.t - a.b) / (a.t - a.b) - .8) < 1e-8);
  const boxes = paint(d); assert.ok(boxes.some(([x, y, w, h]) => x > 100 && x < 200 && Math.abs(y - (180 - a.t)) < .01 && Math.abs(h - (a.t - b.t)) < .01));
});
test('6 the worker also paints without roundRect', () => {
  const frames = [], messages = [], worker = { requestAnimationFrame: (f) => frames.push(f), postMessage: (m) => messages.push(m) };
  load('graph-draw', { self: worker });
  const send = (...data) => worker.onmessage({ data });
  let boxes = 0;
  send('canvas', { getContext: () => ({ beginPath() {}, setTransform() {}, clearRect() {}, translate() {}, fill() {}, rect() { boxes++; } }) });
  send('size', 300, 180, 1); send('look', { calm: true }); send('set', { a: [-20] }); frames.shift()(16);
  assert.ok(boxes > 0); assert.equal(messages[0][0], 'still');
});
test('9 zero change holds the exact cumulative level', () => {
  const d = { a: [5, 0, -2], mode: 'c' }, { cols } = draw.layout(d, 300, 180);
  const boxes = paint(d); assert.equal(cols[1].t, cols[0].t);
  assert.ok(boxes.some(([x, y, w, h]) => x > 100 && x < 200 && Math.abs(y - (180 - cols[1].t)) < .01));
});
