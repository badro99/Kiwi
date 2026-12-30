#!/usr/bin/env node
/* Plusieurs caisses le même jour : la journée classée reste celle du magasin.
 *
 * Une caisse restaurant ne connaît que ce qui s'est vendu depuis SON ouverture ;
 * une caisse boutique repart de la dernière clôture. Chacune écrit pourtant le
 * rapport du jour entier, et la dernière remplaçait les autres : les 25 et
 * 30 novembre et le 1er décembre 2026, trois journées de restaurant ont perdu
 * exactement ce qui avait été vendu avant l'ouverture de la seconde caisse.
 *
 * Le vrai code tourne ici : assets/day-report.js pour le restaurant, plus les
 * registres boutique et maison (bqBuildReport, bqSaveProvisional) de trois
 * caisses. Des journées tirées au sort ouvrent, vendent, remboursent et ferment
 * dans tous les ordres ; après chaque geste, la journée classée doit valoir
 * toutes les ventes du jour, ni une de moins, ni une en double. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import harness from './retail-money-harness.cjs';
import declarations from './js-declarations.cjs';

const ROOT = process.env.KIWI_ROOT || path.resolve(import.meta.dirname, '..');
const RUNS = Number(process.env.KIWI_PROPERTY_RUNS) || 300;
const { world, load, source, TS } = harness;
let passed = 0, failed = 0;
async function check(label, run) {
  try { await run(); passed++; console.log('  ✓ ' + label); }
  catch (e) { failed++; console.error('  ✗ ' + label + '\n    ' + (e && e.message || e)); }
}
/* Tirages reproductibles : une graine par journée, écrite dans l'échec. */
const dice = (seed) => { let x = seed * 2654435761 >>> 0; return (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; }; };
const C = (x) => Math.round(x * 100), sum = (xs) => xs.reduce((n, x) => n + x, 0);

function dayReport(slug, type) {
  const m = new Map([['kiwiPairedVenue', JSON.stringify({ merchant: slug, name: 'Test', type })]]);
  const localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const sent = [], mirror = {}, CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } };
  const c = vm.createContext({ window: { localStorage, addEventListener() {}, dispatchEvent: (e) => sent.push(e), KiwiCloudDoc: { attach: (o) => { mirror.merge = o.merge; return { pull: () => new Promise(() => {}), push() {}, flush() {} }; } } }, localStorage, CustomEvent, Promise, setTimeout, Date, Math, JSON, RegExp, Array, Object, String, Number, console });
  c.window.window = c.window;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/day-report.js'), 'utf8'), c);
  /* `sent` : ce qui part à l'archive ; `mirror.merge` : la fusion de deux copies du classeur. */
  return { DR: c.window.KiwiDayReport, mirror, archived: () => sent.filter((e) => e.type === 'kiwi-day-report-write').map((e) => e.detail.doc.days), doc: () => JSON.parse(m.get('kiwi:dayreports:v1:' + slug)), wipe: () => [...m.keys()].filter((k) => k !== 'kiwiPairedVenue').forEach((k) => m.delete(k)) };
}
function whole(r, sales, where) {
  const sold = sales.filter((s) => s.cents > 0), back = sales.filter((s) => s.cents < 0);
  assert.equal(C(r.gross), sum(sold.map((s) => s.cents)), where + ' · ventes du jour');
  assert.equal(C(r.net), sum(sales.map((s) => s.cents)), where + ' · net');
  assert.equal(r.txns, sold.length, where + ' · nombre de tickets');
  assert.equal(C(r.refunds.amount), sum(back.map((s) => -s.cents)), where + ' · remboursements');
  for (const m of ['cash', 'card']) assert.equal(C(r.methods[m] || 0), sum(sales.filter((s) => s.method === m).map((s) => s.cents)), where + ' · ' + m);
  const items = r.categories.flatMap((x) => x.products);
  assert.equal(sum(items.map((p) => C(p.total))), sum(sales.map((s) => s.cents)), where + ' · articles');
}

/* ── Restaurant : le journal d'une caisse part de son ouverture ── */
{
  const { DR, wipe } = dayReport('resto-test', 'restaurant');
  const day = '2026-10-22', store = { slug: 'resto-test', name: 'Test', type: 'restaurant' }, start = Date.parse(day + 'T09:00:00Z');
  const line = (s) => [{ itemId: 'i' + s.item, name: 'Plat ' + s.item, qty: 1, total: Math.abs(s.cents) / 100 }];
  const build = (till, sales, closedAt) => DR.build({ day, store, source: 'caisse',
    sales: sales.filter((s) => s.ts >= till.openedAt).map((s) => ({ id: s.id, ts: s.ts, amount: s.cents / 100, method: s.method, ref: s.id, ...(s.cents < 0 ? { kind: 'refund' } : {}), otherTill: s.till !== till.n, lines: line(s) })),
    session: { sessionId: till.id, terminalId: 't' + till.n, openedAt: till.openedAt, closedAt: closedAt || 0, openingFloat: 0, terminalCardTotal: till.typed == null ? null : till.typed, discounts: till.off, discountsCount: till.off ? 1 : 0,
      otherTillCash: sum(sales.filter((s) => s.ts >= till.openedAt && s.till !== till.n && s.method === 'cash').map((s) => s.cents)) / 100,
      otherTillCard: till.own ? sum(sales.filter((s) => s.ts >= till.openedAt && s.till !== till.n && s.method === 'card').map((s) => s.cents)) / 100 : 0 } });

  await check(`restaurant · ${RUNS} journées à trois caisses : la journée classée vaut toutes les ventes`, () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const roll = dice(seed), tills = [null, null, null], sales = []; let now = start, services = 0; wipe();
      for (let step = 0; step < 24; step++) {
        now += 60000 * (1 + roll(20));
        const n = roll(3), till = tills[n], act = roll(10), where = `graine ${seed}, geste ${step}`;
        if (!till) { tills[n] = { n, id: 'service-' + (++services), openedAt: now, off: 0 }; continue; }
        if (act === 0) {
          DR.save(build(till, sales, now), { by: 'Test' }); tills[n] = null;
          if (sales.length) whole(DR.load(day, store.slug), sales, where + ' (clôture)');
          continue;
        }
        if (act === 1) till.off += 5;
        sales.push({ id: 's' + sales.length, ts: now, till: n, item: roll(4), method: roll(2) ? 'cash' : 'card', cents: act === 2 && sales.length ? -(1 + roll(900)) : 100 + roll(90000) });
        /* Le fil apporte la vente à toutes les caisses ouvertes, chacune réécrit la journée. */
        const open = tills.filter(Boolean); if (roll(2)) open.reverse();
        open.forEach((t) => DR.save(build(t, sales), { reopen: false }));
        whole(DR.load(day, store.slug), sales, where);
      }
    }
  });

  await check('restaurant · la seconde caisse ferme la dernière : la matinée reste, son tiroir ne compte que lui', () => {
    wipe();
    const a = { n: 0, id: 'A', openedAt: start, off: 10 }, b = { n: 1, id: 'B', openedAt: start + 7200000, off: 5 };
    const sales = [['m1', 1800000, 0, 80500, 'cash'], ['n1', 7800000, 1, 4000, 'cash'], ['n2', 8400000, 0, 3000, 'cash'], ['n3', 9000000, 1, -1000, 'cash']]
      .map(([id, after, till, cents, method]) => ({ id, ts: start + after, till, cents, method, item: 1 }));
    DR.save(build(a, sales, start + 9600000), { by: 'A' });
    const last = build(b, sales, start + 10800000), shown = DR.preview(last);
    whole(shown, sales, 'avant de fermer');
    DR.save(last, { by: 'B' }); DR.save(build(b, sales, start + 10800000), { by: 'B' });
    const kept = DR.load(day, store.slug);
    whole(kept, sales, 'fermée deux fois');
    assert.equal(kept.cash.sales, 30, 'le tiroir de la seconde caisse : 40 encaissés, 10 rendus');
    assert.equal(kept.discounts.amount, 15, 'les remises des deux caisses');
    assert.equal(DR.drawerSessions(kept).length, 2, 'les deux tiroirs');
  });

  await check('restaurant · le total du terminal de paiement ne compte pas deux fois ce que deux caisses ont vu', () => {
    wipe();
    const a = { n: 0, id: 'A', openedAt: start, off: 0 }, b = { n: 1, id: 'B', openedAt: start + 7200000, off: 0 };
    const sales = [['m1', 1800000, 0, 10000], ['n1', 7800000, 1, 5000], ['n2', 9900000, 1, 3000]].map(([id, after, till, cents]) => ({ id, ts: start + after, till, cents, method: 'card', item: 1 }));
    const closeWith = (till, known, after, typed) => { const r = build({ ...till, typed }, known, start + after); r.closed = true; DR.save(r, { by: 'Test' }); return DR.load(day, store.slug).cardReconciliation; };
    assert.equal(closeWith(a, sales.slice(0, 2), 9000000, 150).status, 'matched', 'la première caisse ferme juste');
    const kept = closeWith(b, sales, 10800000, 80);
    assert.deepEqual([kept.kiwi, kept.terminal, kept.status], [180, 180, 'matched'], 'la journée est juste elle aussi');
    assert.equal(closeWith(b, sales, 10800000, 75).gap, -5, 'un vrai écart de 5 reste un écart de 5');
  });

  await check('restaurant · chaque caisse tape le Z de SON terminal : la journée additionne les deux', () => {
    const sales = [['m1', 1800000, 0, 10000], ['n1', 7800000, 1, 5000], ['n2', 9900000, 1, 3000], ['n3', 10200000, 0, 700]].map(([id, after, till, cents]) => ({ id, ts: start + after, till, cents, method: 'card', item: 1 }));
    const close = (till, known, after, typed) => { const r = build({ ...till, typed, own: true }, known, start + after); r.closed = true; DR.save(r, { by: 'Test' }); return DR.load(day, store.slug).cardReconciliation; };
    for (const late of [false, true]) {
      wipe();
      const a = { n: 0, id: 'A', openedAt: start, off: 0 }, b = { n: 1, id: 'B', openedAt: start + 7200000, off: 0 }, all = late ? sales : sales.slice(0, 3);
      if (late) {   /* la seconde ferme d'abord, la première, ouverte depuis le matin, ferme la dernière */
        const first = close(b, all.slice(1), 9950000, 80);
        assert.deepEqual([first.kiwi, first.status], [80, 'matched']);
        assert.equal(close(a, all, 10800000, 107).gap, 0);
        continue;
      }
      assert.deepEqual([close(a, all.slice(0, 2), 9000000, 100).kiwi], [100], 'la première ne répond que de ses 100');
      const kept = close(b, all, 10800000, 80);
      assert.deepEqual([kept.kiwi, kept.terminal, kept.status], [180, 180, 'matched']);
      whole(DR.load(day, store.slug), all, 'la journée reste entière');
      assert.equal(close(b, all, 10800000, 75).gap, -5, 'un vrai écart reste un écart');
    }
  });

  await check('restaurant · une vente annulée quitte la journée, et une remise ne compte jamais deux fois', () => {
    wipe();
    const a = { n: 0, id: 'A', openedAt: start, off: 10 }, b = { n: 1, id: 'B', openedAt: start + 7200000, off: 5 };
    const sales = [['m1', 1800000, 0, 5000], ['n1', 7800000, 1, 4000], ['n2', 8400000, 1, 7000]].map(([id, after, till, cents]) => ({ id, ts: start + after, till, cents, method: 'cash', item: 2 }));
    for (const known of [sales.slice(0, 2), sales, sales.slice(0, 2)]) {
      DR.save(build(a, known), { reopen: false }); DR.save(build(b, known), { reopen: false });
      whole(DR.load(day, store.slug), known, known.length + ' ventes');
    }
    /* La toute première vente du jour, annulée l'après-midi : la caisse ouverte depuis le matin le sait. */
    DR.save(build(b, sales.slice(1)), { reopen: false }); DR.save(build(a, sales.slice(1)), { reopen: false });
    whole(DR.load(day, store.slug), sales.slice(1), 'première vente annulée');
    DR.save(build(a, sales.slice(0, 2)), { reopen: false }); DR.save(build(b, sales.slice(0, 2)), { reopen: false });
    const c = { n: 2, id: 'C', openedAt: start + 8700000, off: 0 };
    DR.save(build(c, sales.slice(0, 2)), { reopen: false }); DR.save(build(b, sales.slice(0, 2)), { reopen: false });
    assert.equal(DR.load(day, store.slug).discounts.amount, 15, 'la remise de B, déjà dans la part gardée, ne s\'ajoute pas');
  });

  /* Deux appareils, deux copies : chacun ferme sans avoir reçu la fermeture de l'autre. */
  await check('restaurant · deux clôtures qui se croisent : l\'archive reçoit la journée entière, jamais une plus petite', async () => {
    const a = { n: 0, id: 'A', openedAt: start, off: 0 }, b = { n: 1, id: 'B', openedAt: start + 7200000, off: 0 };
    const sales = [['m1', 1800000, 0, 80500], ['n1', 7800000, 1, 4000], ['n2', 9900000, 1, 3000]].map(([id, after, till, cents]) => ({ id, ts: start + after, till, cents, method: 'cash', item: 1 }));
    for (const met of [true, false]) {
      const one = dayReport('resto-test', 'restaurant'), two = dayReport('resto-test', 'restaurant');
      /* le matin de la première est arrivé chez la seconde (ou pas : elle était hors ligne) */
      if (met) two.DR.save(build(a, sales.slice(0, 1)), { reopen: false });
      one.DR.save(build(a, sales.slice(0, 2), start + 9600000), { by: 'A' }); two.DR.save(build(b, sales, start + 10800000), { by: 'B' });
      const before = two.archived().length, merged = two.mirror.merge(two.doc(), one.doc()).days[day], again = two.archived().slice(before);
      assert.equal(merged.closedCount, 2, 'les deux fermetures restent au journal');
      if (!met) { assert.equal(again.length, 0, 'une copie qui a perdu la matinée ne remplace pas l\'archive'); continue; }
      whole(merged, sales, 'fusion'); assert.equal(again.length, 1); assert.equal(again[0][day].closedCount, 2); whole(again[0][day], sales, 'archive');
    }
    /* Avant de fermer, la caisse relit le classeur : sans réseau, elle n'attend pas pour toujours. */
    const began = Date.now(); assert.equal(await DR.pull(40), false); assert.ok(Date.now() - began < 2000);
  });
}

/* ── Boutique et maison : le registre part de la dernière clôture du magasin ── */
for (const vertical of ['boutique', 'maison']) {
  const { DR, wipe } = dayReport('test-shop', vertical);
  const tills = [0, 1, 2].map((n) => {
    const w = world(vertical), c = w.c;
    Object.assign(c, { IS_DEMO: false, KiwiDayReport: DR, P: { p: { name: 'Robe' } }, document: { dispatchEvent() {} }, CustomEvent: class {}, bqAnnounceOpen() {}, bqZQueue() {},
      mzReportMoves: () => [], pvPaired: () => ({ name: 'Test', type: vertical }), bqCardZ: null, bqSessionId: () => (c.bqShift ? c.bqShift.sessionId : '') });
    load(c, 'assets/pos-boutique/z-split.js', ['zServiceStart', 'zMarkDay', 'zWholeDay']);
    const names = ['BQ_CLOSED_KEY', 'bqMarkClosed', 'bqReportSales', 'bqReportSession', 'bqBuildReport', 'bqShopFloor', 'bqLastProv', 'bqSaveProvisional'], core = source(`assets/pos-${vertical}.js`);
    vm.runInContext(names.map((name) => declarations.declaration(core, name)).join('\n') + '\nObject.assign(globalThis,{' + names.join(',') + '});', c);
    return { n, c, storage: w.storage };
  });
  /* `faulty` : une relecture sur deux échoue en cours de service (Wi-Fi) ; seule la clôture lit tout, et c'est elle qu'on juge. */
  for (const faulty of [false, true]) await check(`${vertical} · ${Math.ceil(RUNS / 3)} journées à trois caisses${faulty ? ', relectures manquées' : ''} : la journée classée vaut toutes les ventes, chaque tiroir les siennes`, async () => {
    for (let seed = 1; seed <= Math.ceil(RUNS / 3); seed++) {
      const roll = dice(seed + 7000), sales = [], server = []; let now = TS - 4 * 3600000, services = 0; wipe();
      const read = (t) => { server.forEach((s) => { if (s.till !== t.n && !t.c.SALES.some((x) => x.id === s.id)) t.c.SALES.push({ id: s.id, serverId: 'srv-' + s.id, at: new Date(s.ts), by: 'Test', lines: [{ pid: 'p', qty: 1, unit: s.cents / 100 }],
        total: s.cents / 100, remote: true, otherTill: true, parts: [{ m: s.m, amount: s.cents / 100 }], received: s.cents / 100 }); }); return Promise.resolve(0); };
      tills.forEach((t) => { t.c.SALES = []; t.c.bqShift = null; t.storage.clear(); t.c.freshSales = () => (faulty && roll(2) ? Promise.resolve(0) : read(t)); });
      for (let step = 0; step < 18; step++) {
        now += 60000 * (1 + roll(10));
        const t = tills[roll(3)], c = t.c, act = roll(faulty ? 4 : 8), where = `graine ${seed}, geste ${step}`;
        if (!c.bqShift) { c.bqShift = { openedAt: now, openedBy: 'Test', float: 0, moves: [], sessionId: 'service-' + (++services) }; c.bqSaveProvisional(true); void c.freshSales(); await null; }
        else if (act === 0) {
          await read(t);
          const mine = sales.filter((s) => s.till === t.n && s.ts >= c.bqShift.openedAt && s.method === 'cash');
          const r = c.bqBuildReport(null, now); r.closed = true; DR.save(r, { by: 'Test' });
          assert.equal(C(r.cash.sales), sum(mine.map((s) => s.cents)), where + ' · tiroir');
          /* Ce que la caisse montre et imprime : ses ventes à elle, rien d'une autre. */
          const own = sales.filter((s) => s.till === t.n && s.ts >= c.bqShift.openedAt), z = c.bqBuildReport(null, now, 'store');
          assert.equal(C(z.net), sum(own.map((s) => s.cents)), where + ' · le Z de cette caisse seule');
          assert.equal(z.txns, own.length, where + ' · ses tickets seuls');
          assert.equal(C(z.methods.card || 0), sum(own.filter((s) => s.method === 'card').map((s) => s.cents)), where + ' · ses cartes seules');
          assert.equal(C(c.caToday()), C(z.net), where + ' · l\'en-tête dit le même chiffre');
          c.bqMarkClosed(now); c.bqShift = null;
        } else {
          const cash = roll(2), s = { id: 'v' + sales.length, ts: now, till: t.n, cents: 100 + roll(90000), method: cash ? 'cash' : 'card', m: cash ? 'espèces' : 'carte' };
          sales.push(s); server.push(s);
          c.SALES.unshift({ id: s.id, syncId: 'sync-' + s.id, at: new Date(now), by: 'Test', lines: [{ pid: 'p', qty: 1, unit: s.cents / 100 }], total: s.cents / 100, parts: [{ m: s.m, amount: s.cents / 100 }] });
          c.bqSaveProvisional(true); await null; await null;
        }
        await null;
        if (sales.length && (!faulty || !c.bqShift)) whole(DR.load(DR.businessDay(TS), 'test-shop'), sales, where);
      }
    }
  });
}

console.log(failed ? `✗ ${failed} échec(s), ${passed} réussite(s)` : `✓ ${passed} contrôles : plusieurs caisses, une seule journée`);
process.exit(failed ? 1 : 0);
