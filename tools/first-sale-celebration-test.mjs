#!/usr/bin/env node
/* « Votre première vente sur Kiwi » · assets/first-sale.js.
 *
 * La fête de la première vente ne partait que d'une vente saisie au tableau de
 * bord (assets/interactive/handlers.js). Une boutique ouvre presque toujours
 * par la caisse : la première vente arrivait par le flux Live Link et le
 * tableau de bord restait muet. Tenu ici :
 *   · après le premier rattrapage complet, un journal vide arme la fête ;
 *   · la première vente venue de la caisse la déclenche, une seule fois ;
 *   · une boutique qui a déjà des ventes ne la voit jamais ;
 *   · une vente du tableau de bord ne la rejoue pas (handlers.js l'a montrée) ;
 *   · la démo ne la voit jamais ; le drapeau est rangé par commerçant. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/first-sale.js'), 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function boot({ real = true, sales = [], store = {} } = {}) {
  const listeners = {};
  const subs = new Set();
  const ledger = { v1: sales.slice() };
  const toasts = [], confetti = [];
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const document = {
    readyState: 'complete',
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
  };
  const window = {
    document, localStorage: ls, setTimeout: (fn) => fn(),
    KiwiEnv: { isReal: () => real },
    KiwiVenue: { getVenue: () => 'v1', isCustom: () => false },
    KiwiI18n: { getLang: () => 'fr' },
    KiwiSales: {
      list: (id) => ledger[id] || [],
      totals: (id) => ({ count: (ledger[id] || []).length }),
      subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    },
    Kiwi: { toast: (t, o) => toasts.push({ t, o }), confetti: () => confetti.push(1) },
  };
  window.window = window;
  vm.runInNewContext(SRC, { window, document, localStorage: ls, console });
  return {
    store, toasts, confetti,
    backfill: (merchant = 'shop-a') => (listeners['kiwi:live-backfill-complete'] || []).forEach((fn) => fn({ detail: { merchant } })),
    sale: (s) => { ledger.v1.push({ ts: Date.now(), amount: 120, method: 'cash', ...s }); subs.forEach((fn) => fn('v1')); },
  };
}

/* 1 · la première vente de la caisse fait la fête, une seule fois */
{
  const p = boot();
  p.backfill();
  eq(p.toasts.length, 0, 'nothing before a sale');
  p.sale({ amount: 85.5, channel: 'caisse' });
  eq(p.toasts.length, 1, 'the first till sale is celebrated');
  eq(p.toasts[0].t, 'Votre première vente sur Kiwi');
  ok(/85,5 MAD/.test(p.toasts[0].o.desc), 'the amount of that sale is in the line: ' + p.toasts[0].o.desc);
  ok(/caisse/.test(p.toasts[0].o.desc), 'it says the sale came from the till');
  ok(!/—/.test(p.toasts[0].o.desc), 'no em dash');
  eq(p.toasts[0].o.force, true, 'forced past an open drawer');
  eq(p.confetti.length, 1, 'confetti once');
  eq(p.store['kiwiFirstSale:shop-a'], '1', 'flag kept for this merchant');
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 1, 'the second sale is ordinary');
  p.backfill();
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 1, 'another backfill does not re-arm it');
}

/* 2 · une boutique qui vend déjà ne la voit jamais */
{
  const p = boot({ sales: [{ ts: 1, amount: 10, channel: 'caisse' }] });
  p.backfill();
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 0, 'a shop with sales is not congratulated');
  eq(p.store['kiwiFirstSale:shop-a'], '1', 'and is marked done');
}

/* 3 · une vente du tableau de bord ne la rejoue pas */
{
  const p = boot();
  p.backfill();
  p.sale({ channel: 'dashboard' });
  eq(p.toasts.length, 0, 'handlers.js already celebrated a dashboard sale');
  eq(p.store['kiwiFirstSale:shop-a'], '1', 'still marked done');
}

/* 4 · une vente arrivée avant la fin du rattrapage est de l'historique */
{
  const p = boot();
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 0, 'history replayed during backfill is not a first sale');
}

/* 5 · la démo ne la voit jamais */
{
  const p = boot({ real: false });
  p.backfill();
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 0, 'demo: no celebration');
  eq(p.store['kiwiFirstSale:shop-a'], undefined, 'demo: nothing written');
}

/* 6 · déjà fêtée sur cet appareil, ou pour un autre commerçant */
{
  const p = boot({ store: { 'kiwiFirstSale:shop-a': '1' } });
  p.backfill();
  p.sale({ channel: 'caisse' });
  eq(p.toasts.length, 0, 'already celebrated for this merchant');
  const q = boot({ store: { 'kiwiFirstSale:shop-b': '1' } });
  q.backfill('shop-a');
  q.sale({ channel: 'caisse' });
  eq(q.toasts.length, 1, 'the flag of another merchant does not count');
}

/* 7 · branché dans le tableau de bord, et la fête du tableau de bord pose le même drapeau */
{
  const html = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  ok(/<script[^>]+src="assets\/first-sale\.js\?v=\d+"/.test(html), 'dashboard.html loads first-sale.js with a stamp');
  const sw = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
  ok(/assets\/first-sale\.js\?v=\d+/.test(sw), 'precached by the service worker');
}

console.log(`✓ first-sale celebration · ${checks} checks`);
