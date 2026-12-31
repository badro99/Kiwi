/* Kiwi · the sample shop's price lists. The page « Tarifs » asks the server for everything, and the sample shop has none:
 * it said « indisponibles » and stopped there. This file answers in the server's place, for the sample shop only, by the
 * same rules (functions/api/_price-lists.js): prices worked out from the sample catalogue itself, never written anywhere.
 * What one changes lasts as long as the page. Fetched by assets/price-lists.js the first time the sample is asked. */
(() => {
  'use strict';
  const shops = new Map(), fail = (code) => Object.assign(new Error(code), { code });
  const goods = () => { const C = window.KiwiBoutiqueCatalog; try { return C ? C.listProducts().filter((p) => p && !p.archived) : []; } catch (_) { return []; } };
  const main = () => new Map(goods().map((p) => [p.id, { name: String(p.name || ''), cents: Math.round((+p.priceMAD || 0) * 100), cost: Number(p.cost) > 0 ? Math.round(Number(p.cost) * 100) : null }]));
  /* a rounded price never becomes free: when the step would bring it to nothing, it keeps its cents */
  const derive = (cents, pct, step) => { if (!(cents > 0)) return 0; const raw = Math.max(1, Math.round(cents * (10000 + Math.round((+pct || 0) * 100)) / 10000)), out = step > 0 ? Math.round(raw / step) * step : raw; return out > 0 ? out : raw; };
  const word = (fr, en, ar) => { const l = document.documentElement.lang; return l === 'en' ? en : l === 'ar' ? ar : fr; };
  const shop = () => {
    const V = window.KiwiVenue, id = String((V && V.getCurrentVenue && V.getCurrentVenue()) || ''); if (shops.has(id)) return shops.get(id);
    /* one list to begin with: what a reseller pays, 15 % under the shelf, on invoices and at the till */
    const s = { n: 1, name: '', lists: [{ id: 'sample-1', name: word('Revendeurs', 'Resellers', 'البائعون'), channels: ['till', 'invoices'], prices: new Map() }], clients: new Map() };
    for (const [k, p] of main()) { const c = derive(p.cents, -15, 100); if (c > 0) s.lists[0].prices.set(k, c); } shops.set(id, s); return s;
  };
  const find = (s, id) => { const l = s.lists.find((x) => x.id === id); if (!l) throw fail('not-found'); return l; }, named = (s, name, me) => { const n = String(name || '').trim(); if (!n) throw fail('name-required'); if (s.lists.some((x) => x !== me && x.name.toLowerCase() === n.toLowerCase())) throw fail('name-taken'); return n; };
  const ask = {
    '': (s, q, b) => {
      if (!b) return { lists: [{ id: 'main', name: s.name, isMain: true, defaultName: !s.name, channels: [], priced: 0, clients: 0 }, ...s.lists.map((l) => ({ id: l.id, name: l.name, isMain: false, shared: false, channels: l.channels, priced: l.prices.size, clients: [...s.clients.values()].filter((x) => x === l.id).length }))] };
      if (b.action === 'create') {
        const name = named(s, b.name), from = b.base === 'main' || b.base === 'empty' ? null : find(s, b.base), l = { id: 'sample-' + ++s.n, name, channels: b.channels || [], prices: new Map() };
        if (b.base !== 'empty') for (const [k, p] of main()) { const c = derive(from && from.prices.has(k) ? from.prices.get(k) : p.cents, b.pct, b.step); if (c > 0) l.prices.set(k, c); }
        s.lists.push(l); return { id: l.id, seeded: l.prices.size };
      }
      if (b.action === 'update') { if (b.id === 'main') { s.name = named(s, b.name); return { id: 'main' }; } const l = find(s, b.id); if (b.name != null) l.name = named(s, b.name, l); if (b.channels) l.channels = b.channels; return { id: l.id }; }
      if (b.action === 'delete' || b.action === 'archive') { const l = find(s, b.id); s.lists = s.lists.filter((x) => x !== l); for (const [c, id] of [...s.clients]) if (id === l.id) { if (b.replacement && b.replacement !== 'main') s.clients.set(c, b.replacement); else s.clients.delete(c); } return { id: l.id, deleted: true, archived: false }; }
      return {};
    },
    '/prices': (s, q, b) => {
      const M = main();
      if (!b) {
        const item = q.get('item'), id = q.get('list');
        if (item) { const p = M.get(item); if (!p) throw fail('not-found'); return { item: { itemKey: item, name: p.name, mainCents: p.cents, costCents: p.cost }, lists: [{ id: 'main', isMain: true, cents: p.cents, source: 'main' }, ...s.lists.map((l) => ({ id: l.id, name: l.name, channels: l.channels, cents: l.prices.has(item) ? l.prices.get(item) : p.cents, source: l.prices.has(item) ? 'list' : 'main' }))] }; }
        return { prices: (id === 'main' ? [...M].map(([k, p]) => [k, p.cents]) : [...find(s, id).prices]).map(([itemKey, cents]) => ({ itemKey, variantKey: '', cents })) };
      }
      if (b.action === 'derive') {
        const l = find(s, b.listId), plan = { total: 0, changed: 0, belowCost: 0, samples: [] }; let written = 0;
        for (const [k, p] of M) { if (!(p.cents > 0)) continue; const cents = derive(p.cents, b.pct, b.step), before = l.prices.has(k) ? l.prices.get(k) : p.cents, under = p.cost != null && cents < p.cost; plan.total++; plan.changed += before !== cents; plan.belowCost += under; if ((under || before !== cents) && plan.samples.length < 8) plan.samples.push({ itemKey: k, name: p.name, before, cents, costCents: p.cost, belowCost: under }); if (!b.preview) { l.prices.set(k, cents); written++; } }
        return b.preview ? { preview: true, ...plan } : { written };
      }
      let written = 0, removed = 0; for (const r of b.rows || []) { const l = find(s, r.listId); if (r.price === 0 && !r.free) throw fail('zero-price'); if (r.price == null) { removed++; l.prices.delete(r.itemKey); } else { written++; l.prices.set(r.itemKey, r.price); } } return { written, removed };
    },
    '/clients': (s, q, b) => { if (!b) return { clients: [...s.clients].map(([clientId, listId]) => ({ clientId, listId })) }; if (b.listId) { find(s, b.listId); s.clients.set(b.clientId, b.listId); } else s.clients.delete(b.clientId); return { written: 1 }; },
    /* what an invoice asks: the price of each article for this list, or for this customer's */
    '/resolve': (s, q, b) => { const M = main(), id = b.listId || s.clients.get(b.clientId) || 'main', l = s.lists.find((x) => x.id === id); return { listId: l ? id : 'main', lines: (b.items || []).map((i) => ({ itemKey: i.itemKey, qty: i.qty || 1, unitCents: l && l.prices.has(i.itemKey) ? l.prices.get(i.itemKey) : M.has(i.itemKey) ? M.get(i.itemKey).cents : null })) }; },
    /* the sample's own sales were all made at the shelf price: nothing is invented here */
    '/sales': () => ({ lists: [], flags: [], unattributed: { count: 0, cents: 0 } }),
  };
  document.addEventListener('kiwi:sample-prices', (e) => {
    const d = e.detail, [path, q] = String(d.path || '').split('?');
    try { if (!ask[path]) throw fail('unavailable'); d.take({ ok: true, ...ask[path](shop(), new URLSearchParams(q || ''), d.body) }); } catch (x) { d.no(x.code ? x : fail('unavailable')); }
  });
})();
