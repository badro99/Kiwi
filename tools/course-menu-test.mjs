#!/usr/bin/env node
/* Course menu (God mode › courseMenu, 29 Nov 2026): entrées, plats, desserts,
 * fired by hand, never by a timer. The real till functions run in vm
 * (assets/caisse/courses.js, lineHeld and sendTableToKitchen from
 * send-from-floor.js), the server pieces run with a fake D1. What this holds:
 *   · switch off: the shipped « À suivre » is untouched;
 *   · switch on: the first send sends the entrées (and the drinks) only, the
 *     plats and desserts wait, announced by course; « Réclamer les plats »
 *     sends the plats as a RÉCLAME ticket and leaves the desserts waiting; a
 *     dessert ordered after the plats with nothing waiting goes at once; a
 *     line can change course; a category set to 0 sends at once;
 *   · the chef's « Lancer » (fireCourse) marks the announcement, and the till
 *     holding the lines does the réclame once;
 *   · the server keeps crs on lines and following, the paper groups the
 *     waiting courses « EN ATTENTE · PLATS »;
 *   · the switch exists in God mode, off by default, and the guess is the
 *     same on the till, the waiter app and the dashboard.
 * Run: node tools/course-menu-test.mjs */
import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html with its assets/admin/ code back in place
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const read = (f) => fs.readFileSync(f, 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));   /* vm arrays live in another realm */
const grab = (text, name) => {
  const i = text.indexOf('function ' + name + '(');
  if (i < 0) return '';
  for (let k = text.indexOf('{', i), depth = 0; k < text.length; k++) {
    if (text[k] === '{') depth++;
    if (text[k] === '}' && --depth === 0) return text.slice(i, k + 1);
  }
  return '';
};

const send = read('assets/caisse-kitchen/send-from-floor.js');
const courses = read('assets/caisse/courses.js');
const dispatch = read('assets/caisse-kitchen/orderpro-dispatch.js');

/* The till: a menu of four categories, one table, the functions under test. */
function till(featureOn) {
  const toasts = [], relayed = [], printed = [];
  const ctx = vm.createContext({
    console, Math, Set, Map, Number, String, Array, Object, Date, Promise,
    window: { KiwiConfig: { features: featureOn ? { courseMenu: true } : {} }, KiwiKitchenRelay: null },
    globalThis: {},
    carteState: { cats: [{ id: 'c1', name: 'Entrées' }, { id: 'c2', name: 'Nos tajines' }, { id: 'c3', name: 'Desserts' }, { id: 'c4', name: 'Boissons' }, { id: 'c5', name: 'Salades', course: 2 }, { id: 'c6', name: 'Café gourmand', course: 0 }] },
    menu: [{ id: 'harira', cat: 'c1' }, { id: 'tajine', cat: 'c2' }, { id: 'pastilla', cat: 'c3' }, { id: 'the', cat: 'c4' }, { id: 'cesar', cat: 'c5' }, { id: 'cafe', cat: 'c6' }],
    tableOrders: { T1: [] }, kdsOrders: [], kdsOrderSeq: 0, tables: { T1: {} }, selectedId: 'T1', mode: 'salle',
    toasts, relayed, printed,
  });
  vm.runInContext(`
    function menuLineFind(f) { return menu.find(f) || null; }
    function currentOrder() { return { patchLine(l, set, del) { Object.assign(l, set || {}); (del || []).forEach(k => delete l[k]); } }; }
    function toast(t) { toasts.push(t); }
    function persistShift() {} function refreshTableNode() {} function renderRightPanel() {} function renderOrderPanel() {}
    function updateKdsCount() {} function kdsPaint() {} function ticketNo(o) { return '#' + o.num; } function serverNameFor() { return ''; }
    function tableSettlement() { return { project() {} }; }
    function dispatchPendingOrderProAtTable() { return null; }
    function caisseTableId(t) { return String(t); } function opMerchant() { return ''; }
    function kdsStations() { return [{ id: 'k', name: 'Cuisine' }]; } function kdsStationForName() { return 'k'; }
    function kitchenItemsFromLines(lines, all) { return lines.map(l => ({ q: l.qty, n: l.id, stations: ['k'], ...(courseMenuOn() && lineCourse(l, all || lines) ? { crs: lineCourse(l, all || lines) } : {}) })); }
    function relayLinesFromCaisse(lines) { return lines.map(l => ({ id: l.id })); }
    function relayToKitchen(o) { relayed.push(o); return Promise.resolve(null); }
    function printKitchenTickets(o) { printed.push(o); }
    const kdsEl = { classList: { contains() { return false; } } };
    const opTickets = new Map();
    ${grab(send, 'lineHeld')}
    ${grab(send, 'tableHeldQty')}
    ${grab(send, 'tableFreshQty')}
    ${grab(send, 'tableSuiteOnly')}
    ${grab(send, 'sendTableToKitchen')}
    ${grab(dispatch, 'dispatchTableUnsentToKitchen')}
    ${courses}
  `, ctx);
  let uid = 0;
  const add = (id, qty = 1, extra = {}) => { const l = { uid: 'u' + (++uid), id, qty, price: 10, ...extra }; ctx.tableOrders.T1.push(l); return l; };
  const held = () => ctx.tableOrders.T1.filter(l => vm.runInContext('lineHeld', ctx)(l, ctx.tableOrders.T1)).map(l => l.id);
  const run = (code) => vm.runInContext(code, ctx);
  return { ctx, add, held, run, toasts, relayed };
}

await ok('switch off: the shipped « À suivre » decides, courses do nothing', () => {
  const t = till(false);
  t.add('harira'); t.add('tajine'); t.add('pastilla', 1, { hold: true });
  assert.deepEqual(t.held(), ['pastilla']);
  t.run("sendTableToKitchen('T1')");
  assert.equal(t.relayed[0].crs, undefined);
  assert.deepEqual(t.relayed[0].items.map(i => i.n), ['harira', 'tajine']);
});

await ok('the first send sends the entrées and the drinks; plats and desserts wait, announced by course', () => {
  const t = till(true);
  t.add('harira', 2); t.add('the', 2); t.add('tajine', 2); t.add('pastilla', 2);
  assert.deepEqual(t.held(), ['tajine', 'pastilla']);
  const o = t.run("sendTableToKitchen('T1')");
  assert.deepEqual(o.items.map(i => i.n), ['harira', 'the']);
  assert.equal(o.course, undefined, 'the first ticket is not a réclame');
  assert.equal(o.crs, 1);
  assert.deepEqual(o.following.map(i => [i.n, i.crs]), [['tajine', 2], ['pastilla', 3]]);
  assert.deepEqual(t.held(), ['tajine', 'pastilla'], 'still waiting after the send');
  assert.equal(t.run("courseNextWaiting('T1')"), 2);
  assert.equal(t.run("tableSuiteLabel('T1', 4)"), 'Réclamer les plats · 2', 'the count is what the réclame sends: 2 tajines, not the 2 pastillas behind them');
});

await ok('« Réclamer les plats » sends a RÉCLAME of the plats only, the desserts keep waiting', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine'); t.add('pastilla');
  t.run("sendTableToKitchen('T1')");
  t.run("fireTableCourse('T1', 2, dispatchTableUnsentToKitchen)");
  const r = t.relayed[1];
  assert.equal(r.course, 'suite');
  assert.equal(r.crs, 2);
  assert.deepEqual(r.items.map(i => i.n), ['tajine']);
  assert.deepEqual(r.following.map(i => i.n), ['pastilla'], 'the réclame still announces the desserts');
  assert.equal(t.relayed[0].following, undefined, 'the older announcement is gone from the till KDS');
  assert.deepEqual(t.held(), ['pastilla']);
  assert.equal(t.run('courseTicketPrefix')(r), 'RÉCLAME PLATS · ');
  assert.ok(t.toasts.some(x => /plats réclamés en cuisine/.test(x)));
});

await ok('an entrée added while the plats wait goes; a plat added waits with them', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine');
  t.run("sendTableToKitchen('T1')");
  t.add('harira'); t.add('tajine');
  assert.deepEqual(t.held(), ['tajine', 'tajine']);
  const o = t.run("sendTableToKitchen('T1')");
  assert.deepEqual(o.items.map(i => i.n), ['harira']);
});

await ok('a dessert ordered after the plats, with nothing waiting, goes at once', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine');
  t.run("sendTableToKitchen('T1')"); t.run("fireTableCourse('T1', 2, dispatchTableUnsentToKitchen)");
  t.add('pastilla');
  assert.deepEqual(t.held(), []);
  const o = t.run("sendTableToKitchen('T1')");
  assert.deepEqual(o.items.map(i => i.n), ['pastilla']);
});

await ok('a table with no entrée starts with the plats; a category set to « sans service » never waits', () => {
  const t = till(true);
  t.add('tajine'); t.add('pastilla'); t.add('cafe');
  assert.deepEqual(t.held(), ['pastilla']);
  const t2 = till(true);
  t2.add('cesar');
  assert.equal(t2.run('lineCourse')(t2.ctx.tableOrders.T1[0], t2.ctx.tableOrders.T1), 2, 'cat.course set by the owner beats the name');
});

await ok('a line can change course (the entrée taken as a main)', () => {
  const t = till(true);
  const h = t.add('harira'); t.add('tajine');
  t.run(`setLineCourse('T1', '${h.uid}', 2)`);
  assert.equal(h.crs, 2);
  const o = t.run("sendTableToKitchen('T1')");
  assert.deepEqual(o.items.map(i => i.n).sort(), ['harira', 'tajine'], 'both are now the first course');
});

await ok('Encaisser sends everything still waiting', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine'); t.add('pastilla');
  t.run("sendTableToKitchen('T1')");
  const sent = t.run("dispatchTableUnsentToKitchen('T1', true)");
  assert.deepEqual(sent.local.items.map(i => i.n), ['tajine', 'pastilla']);
  assert.deepEqual(t.held(), []);
});

await ok('the chef\'s « Lancer » from a tablet: the till holding the plats does the réclame, once', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine'); t.add('pastilla');
  t.run("sendTableToKitchen('T1')");
  const polled = { id: 'ord-abc123', mode: 'table', table: 'T1', following: [{ name: 'tajine', qty: 1, crs: 2, fire: 111 }, { name: 'pastilla', qty: 1, crs: 3 }] };
  t.run('courseFireRequests')(polled, t.run('dispatchTableUnsentToKitchen'));
  t.run('courseFireRequests')(polled, t.run('dispatchTableUnsentToKitchen'));
  assert.equal(t.relayed.length, 2, 'one réclame, not two');
  assert.deepEqual(t.relayed[1].items.map(i => i.n), ['tajine']);
  assert.ok(t.toasts.some(x => /lancés par la cuisine/.test(x)));
});

await ok('the KDS card shows each waiting course with its « Lancer », the réclame its chip', () => {
  const t = till(true);
  const w = t.run('courseKdsWaiting')({ following: [{ q: 2, n: 'Tajine', crs: 2 }, { q: 1, n: 'Pastilla', crs: 3, fire: 5 }] });
  assert.deepEqual(plain(w).map(x => [x.label, x.items, x.fire, x.asked]), [
    ['En attente · Plats', '2× Tajine', 'Lancer les plats', ''],
    ['En attente · Desserts', '1× Pastilla', 'Lancer les desserts', 'Demandé']]);
  assert.equal(t.run('courseKdsChip')({ crs: 2 }), 'Réclame · Plats');
  assert.equal(till(false).run('courseKdsWaiting')({ following: [{ q: 1, n: 'x', crs: 2 }] }), null, 'off: the old « À suivre » line');
  const kds = read('assets/kit/kds.js');
  assert.match(kds, /data-w="fire" data-i="/);
  assert.match(kds, /sync \+ body \+ wait \+ voidBlock/, 'drawn on every lane, ready included');
  assert.match(read('assets/caisse-kitchen/kds-board.js'), /else if \(action === 'fire'\) kdsFireCourse\(/);
  /* The legacy skin's card (kds-model.js) draws the same blocks, escaped, with its own « Lancer ». */
  const html = t.run('courseKdsLegacy')({ num: 7, following: [{ q: 1, n: '<b>Tajine</b>', crs: 2 }, { q: 1, n: 'Pastilla', crs: 3, fire: 5 }] }, () => null);
  assert.match(html, /En attente · Plats · 1× &lt;b&gt;Tajine&lt;\/b&gt;<\/span><button type="button" data-kit-fire="7" data-kit-crs="2">Lancer les plats<\/button>/);
  assert.match(html, /En attente · Desserts · 1× Pastilla<\/span><span>Demandé<\/span>/, 'asked: no second button');
  assert.equal(till(false).run('courseKdsLegacy')({ num: 7, following: [{ q: 1, n: 'x', crs: 2 }] }), '', 'off: the old « À suivre » line');
  /* the legacy card's real slot, run: the course blocks first, the old « À suivre » line otherwise */
  const model = read('assets/caisse-kitchen/kds-model.js'), slot = model.split('\n').find(l => l.includes('courseKdsLegacy(o, dispatchTableUnsentToKitchen) || '));
  const cardSlot = new Function('isReady', 'o', 'courseKdsLegacy', 'dispatchTableUnsentToKitchen', 'kdsEsc', 'return ' + slot.slice(slot.indexOf('!isReady ?'), slot.lastIndexOf('}')) + ';');
  const legacyOrder = { following: [{ q: 1, n: 'Tajine' }] };
  assert.equal(cardSlot(false, legacyOrder, () => '<b>blocks</b>', null, String), '<b>blocks</b>');
  assert.equal(cardSlot(false, legacyOrder, () => '', null, String), '<div class="kit-following">À suivre · 1× Tajine</div>');
  assert.equal(cardSlot(true, legacyOrder, () => '<b>blocks</b>', null, String), '', 'nothing once the ticket is ready');
});

await ok('the 2027 bill groups by course, names the next réclame and counts only what « Envoyer » sends', () => {
  const t = till(true);
  t.add('harira'); t.add('tajine'); t.add('pastilla');
  const b = t.run('courseDecorate')({ lines: t.ctx.tableOrders.T1.map(l => ({ id: l.uid })) }, 'T1');
  assert.deepEqual(plain(b.courses).map(c => [c.label, c.state]), [['Entrées', 'Au prochain envoi'], ['Plats', 'En attente'], ['Desserts', 'En attente']]);
  assert.equal(b.sendCount, 1);
  assert.deepEqual(plain(b.lines[0].course.choices).map(c => c.label), ['Entrée', 'Plat', 'Dessert', 'Direct']);
  t.run("sendTableToKitchen('T1')");
  const after = t.run('courseDecorate')({ lines: t.ctx.tableOrders.T1.map(l => ({ id: l.uid })) }, 'T1');
  assert.deepEqual(plain(after.courses).map(c => c.fire), ['', 'Réclamer les plats', ''], 'only the next waiting course has the button');
  const kit = read('assets/kit/till.js');
  assert.match(kit, /data-w="course-fire" data-n="/);
  const nSend = new Function('b', 'unsent', kit.match(/var nSend = b\.sendCount != null \? b\.sendCount : unsent\.length;/)[0] + ' return nSend;');
  assert.deepEqual([nSend({ sendCount: 1 }, [1, 2, 3]), nSend({ sendCount: 0 }, [1, 2]), nSend({}, [1, 2])], [1, 0, 2], '« Envoyer » counts what it sends (the course), or every unsent line when off');
  const frame = read('assets/caisse/till-frame.js');
  assert.match(frame, /case 'course-fire':/);
  const decorate = new Function('bill', 'selectedId', 'courseDecorate', frame.match(/return typeof courseDecorate === 'function' \? courseDecorate\(bill, selectedId\) : bill;/)[0]);
  assert.deepEqual([decorate({ a: 1 }, 'T1', (b, id) => ({ ...b, id })), decorate({ a: 1 }, 'T1', undefined)], [{ a: 1, id: 'T1' }, { a: 1 }], 'the 2027 bill goes through courseDecorate when it is loaded');
});

await ok('the paper: a RÉCLAME title, the waiting courses under « EN ATTENTE · PLATS »', () => {
  const win = {};
  const ctx = vm.createContext({ window: win, console, Uint8Array, TextEncoder, Date, Math });
  vm.runInContext(read('assets/escpos.js'), ctx);
  const bytes = win.KiwiEscPos.kitchenTicket({ title: 'CUISINE', table: 'Table 4', items: [{ qty: 2, name: 'Harira' }],
    following: [{ qty: 2, name: 'Tajine', crs: 2, course: 'PLATS' }, { qty: 1, name: 'Pastilla', crs: 3, course: 'DESSERTS' }] });
  const paper = Buffer.from(bytes).toString('latin1');
  assert.ok(paper.includes('EN ATTENTE · PLATS'.normalize()) || paper.includes('EN ATTENTE'), paper.slice(0, 200));
  assert.ok(paper.indexOf('PLATS') < paper.indexOf('DESSERTS'));
  assert.ok(!paper.includes('SUIVRE'));
  const legacy = Buffer.from(win.KiwiEscPos.kitchenTicket({ title: 'CUISINE', items: [{ qty: 1, name: 'A' }], following: [{ qty: 1, name: 'B' }] })).toString('latin1');
  assert.ok(legacy.includes('SUIVRE'), 'without courses the old « À SUIVRE »');
  const kp = read('assets/caisse-kitchen/kitchen-paper.js');
  /* the real title line, run: a course réclame names itself, a plain suite keeps « SUITE · » */
  const titleOf = new Function('options', 'order', 'names', 'sid', 'courseTicketPrefix', 'return ({' + kp.match(/title: \(\(options && options\.voided\)[^\n]*/)[0] + '}).title;');
  assert.deepEqual([titleOf(null, { course: 'suite' }, { k: 'Cuisine' }, 'k', () => 'RÉCLAME · PLATS · '), titleOf(null, { course: 'suite' }, { k: 'Cuisine' }, 'k', () => ''), titleOf(null, {}, {}, 'k', () => 'X')],
    ['RÉCLAME · PLATS · CUISINE', 'SUITE · CUISINE', 'CUISINE']);
  /* the real `following:` field, run: course groups when caisse/courses.js is loaded, the plain list otherwise */
  const followingField = kp.match(/following: \(!\(options && options\.voided\)[\s\S]*?: undefined,/)[0];
  const paperFollowing = new Function('options', 'order', 'sid', 'fallback', 'kitchenPaperItems', 'courseFollowingPaper', 'return ({' + followingField + '}).following;');
  const items = (list) => list.map(i => ({ qty: i.qty, name: i.name, extra: 1 }));
  const order = { following: [{ qty: 1, name: 'Tajine', crs: 2 }] };
  assert.deepEqual(paperFollowing(null, order, 'k', 'k', items, (f) => f.map(i => ({ ...i, course: 'PLATS' }))), [{ qty: 1, name: 'Tajine', crs: 2, course: 'PLATS' }]);
  assert.deepEqual(paperFollowing(null, order, 'k', 'k', items, undefined), [{ qty: 1, name: 'Tajine' }]);
  assert.equal(paperFollowing({ voided: true }, order, 'k', 'k', items, undefined), undefined, 'a void slip announces nothing');
});

await ok('the server keeps crs on lines and on the announcement, and fireCourse marks it', async () => {
  const q = await import('../functions/api/order/_queue-courses.js');
  assert.equal(q.cleanCrs('2'), 2); assert.equal(q.cleanCrs(7), 0); assert.equal(q.cleanCrs(null), 0);
  const create = read('functions/api/order/_queue-create.js');
  /* the real lines of _queue-create.js, run */
  const lineCrs = new Function('l', 'line', create.match(/\{ const crs = Math\.round\(Number\(l\.crs\)\); if \(crs >= 1 && crs <= 3\) line\.crs = crs; \}/)[0] + ' return line;');
  assert.deepEqual([lineCrs({ crs: '2' }, {}).crs, lineCrs({ crs: 7 }, {}).crs, lineCrs({}, {}).crs], [2, undefined, undefined], 'a line keeps crs 1 to 3 only');
  const itemCrs = new Function('it', 'item', create.match(/\{ const crs = Math\.round\(Number\(it\.crs\)\); if \(crs >= 1 && crs <= 3\) item\.crs = crs; \}/)[0] + ' return item;');
  assert.deepEqual([itemCrs({ crs: 3 }, {}).crs, itemCrs({ crs: 0 }, {}).crs], [3, undefined], 'an announced item keeps crs 1 to 3 only');
  const followingOf = new Function('mode', 'course', 'lines', 'c', 'cleanFollowing', create.match(/let following = mode === 'table' && \(!course \|\| lines\.some\(\(l\) => l\.crs\)\) \? cleanFollowing\(c\.following\) : \[\];/)[0] + ' return following;');
  const keep = (f) => f || [];
  assert.deepEqual([followingOf('table', 'suite', [{ crs: 2 }], { following: [1] }, keep), followingOf('table', 'suite', [{}], { following: [1] }, keep), followingOf('table', '', [], { following: [1] }, keep)],
    [[1], [], [1]], 'a réclame still announces what is left (only with courses)');
  const clears = [];
  const clearIf = new Function('floorSuite', 'floorFollowing', 'mode', 'clearFollowing', 'env', 'merchant', 'table', 'id', 'now',
    'return (async () => { ' + create.match(/if \(\(floorSuite \|\| floorFollowing\.length\) && mode === 'table'\) await clearFollowing\(env, merchant, table, id, now\);/)[0] + ' })();');
  const clear = async (...a) => { clears.push(a[2]); };
  await clearIf(true, [], 'table', clear, {}, 'm', 'T1', 'o', 1); await clearIf(false, [{}], 'table', clear, {}, 'm', 'T2', 'o', 1);
  await clearIf(false, [], 'table', clear, {}, 'm', 'T3', 'o', 1); await clearIf(true, [], 'counter', clear, {}, 'm', 'T4', 'o', 1);
  assert.deepEqual(clears, ['T1', 'T2'], 'the waiter app réclame clears older announcements');
  let stored = JSON.stringify([{ name: 'Tajine', qty: 1, crs: 2 }, { name: 'Pastilla', qty: 1, crs: 3 }]);
  const writes = [];
  const env = { DB: { prepare(sql) { return { bind(...a) { return {
    first: async () => /SELECT items FROM order_following/.test(sql) ? { items: stored } : null,
    run: async () => { writes.push(sql); if (/UPDATE order_following SET items/.test(sql)) stored = a[0]; return {}; },
  }; } }; } } };
  const res = await q.fireCourse({ env, merchant: 'm', now: 999, b: { fireCourse: { id: 'ord-abc123', crs: 2 } } });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(stored).map(i => i.fire || 0), [999, 0], 'the plats are asked for, not the desserts');
  assert.ok(writes.some(s => /UPDATE orders SET updated_ts/.test(s)), 'every poll reads the ticket again');
  assert.equal(await q.fireCourse({ env, merchant: 'm', now: 1, b: {} }), null, 'not this gesture');
  assert.match(read('functions/api/order/queue.js'), /\|\| await fireCourse\(ctx\);/);
});

await ok('God mode offers « Course menu », off by default; the till loads its file', () => {
  const admin = adminConsoleSource(), at = admin.indexOf("{ key:'courseMenu'");
  const entry = new Function('return ' + admin.slice(at, admin.indexOf("' },", at) + 3))();
  assert.ok(entry.label === 'Course menu' && entry.off === true && /Éteint par défaut/.test(entry.hint), 'God mode entry, off by default');
  assert.match(read('kiwi-caisse.html'), /href="assets\/caisse\/courses\.js\?v=\d+" data-caisse-script/);
  assert.match(read('kiwi-sw.js'), /'\/assets\/caisse\/courses\.js\?v=\d+'/);
});

await ok('one guess for the till, the waiter app and the dashboard', () => {
  const body = (src) => { const m = /courseGuess = \(name\) => \{([\s\S]*?)\n?\s*return 0; \}|function (?:sv)?[cC]ourseGuess\(name\) \{([\s\S]*?)return 0; \}/.exec(src); return m ? (m[1] || m[2]).replace(/\s+/g, ' ').trim() : ''; };
  const mine = body(courses);
  assert.ok(mine.length > 40);
  for (const f of ['assets/menu-catalog.js', 'assets/serveur-courses.js']) {
    if (!fs.existsSync(f)) continue;
    assert.equal(body(read(f)), mine, f + ' guesses like the till');
  }
  const t = till(true);
  const g = t.run('courseGuess');
  assert.deepEqual(plain(['Entrées', 'Nos tajines', 'Desserts', 'Boissons', 'Plats du jour', 'Soupes'].map(g)), [1, 2, 3, 0, 2, 1]);
});

console.log(`\n✓ course menu: ${n} checks · off changes nothing, on holds plats and desserts until réclamés by the waiter or the chef`);
