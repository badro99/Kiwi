/* Kiwi · the sales channels under the living sky, from the same books and the
 * same split as the rings « Ventes par canal » (design-vexel-layout.js).
 *
 * read()          : { known, demo, total, list: [{ id, label, amount }] } for the period on screen
 * slice(id, edges): the money of one channel between each pair of moments
 *
 * Nothing is estimated in a real shop: a sale without a channel stays out of every
 * chip. The sample shop has a channel on each of its tickets: its chips add those up.
 * rows(from, to)   : the sample shop's tickets between two moments, to read and never to change. */
window.KiwiHomeChannels = (function () {
  'use strict';
  const tryIt = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (_) { return d; } };
  const V = () => window.KiwiVenue || {}, venue = () => tryIt(() => V().getVenue(), '');
  const real = () => tryIt(() => window.KiwiEnv.isReal(), false) || tryIt(() => V().isCustom(), false);
  function trade() {
    const T = window.KiwiTrades, d = tryIt(() => V().getCurrentVenueData(), null); let raw = d && (d.subtype || d.type) || ''; const sure = tryIt(() => V().getVenueType(), ''), base = raw && T && T.base ? T.base(raw) : raw;
    if (sure && (!raw || base !== sure)) raw = sure; return raw || tryIt(() => localStorage.getItem('kiwiBizType'), '') || 'autre';
  }
  const empty = [];
  const ledgerRows = (api) => { const list = tryIt(() => api.list(venue()), empty); return list.length ? list : empty; };
  const sales = () => ledgerRows(window.KiwiSales), refunds = () => ledgerRows(window.KiwiRefunds);
  function channels(ledger) {
    const T = window.KiwiTrades, C = window.KiwiChannelSales, t = trade(), list = T && T.channels ? T.channels(t) : [], L = (T && T.CHANNELS) || {}, l = document.documentElement.lang, name = (id) => list.find((c) => c.id === id) || { id, label: (L[id] && (L[id][l] || L[id].fr)) || C.appName(id) };
    if (!C || !C.rings) return list; if (!real()) { const D = window.KiwiDemoClock, own = D && D.ways ? D.ways(venue()) : []; return own.length ? own.map(name) : list; }
    return C.rings(list.map((c) => c.id), ledger, document.documentElement.getAttribute('data-kiwi-country') || '', T, t).map(name);
  }
  function rows(a, z) { const R = window.KiwiDayReport, C = window.KiwiDemoClock, end = Math.min(z, Date.now() + 1), out = []; if (!R || !C || !(end > a)) return out; for (let d = R.businessDay(a), n = 0; n < 400 && R.dayBounds(d).from < end; d = R.shiftDay(d, 1), n++) for (const r of C.peek(d)) if (r.ts >= a && r.ts < end) out.push(r); return out; }
  const cents = (v) => Math.round(v * 100);
  /* A moving cutoff changes just one lookup. Never round a subtotal or run the ring
     calculation on refunds: a ring cannot represent a negative balance. */
  function* index(list, { ids, t, demo }, original) {
    const C = window.KiwiChannelSales, T = window.KiwiTrades, buckets = new Map(), byId = new Map(), labels = new Map();
    const cheque = ids.includes('cheque'), prefix = 'Remboursement · ', pending = [];
    function put(id, ts, value) {
      if (!value) return;
      id = id || ''; /* Unknown money belongs in the denominator only. */
      let a = buckets.get(id); if (!a) buckets.set(id, a = []);
      a.push({ ts, value });
    }
    const key = (r) => C?.key ? C.key(r, ids, T, t) : ids.includes(r.channel) ? r.channel : '';
    let n = 0;
    for (const r of list) {
      if (++n % 256 === 0) yield;
      if (!r) continue;
      const ts = +r.ts, value = r.amountCents ?? cents(r.amount);
      if (demo) { put(r.channel, ts, value); continue; }
      if (original) { put(original(r, ts), ts, -Math.abs(value)); continue; }
      if (value < 0 || r.kind === 'refund') { pending.push(r); continue; }
      const id = key(r), ref = r.saleId || r.id;
      if (value && ref) byId.set(String(ref), id);
      if (value && r.label) {
        const name = (prefix + r.label).slice(0, 80);
        if (!labels.has(name)) labels.set(name, []);
        labels.get(name).push({ ts, id });
      }
      /* The shared rules own split tenders, delivery debt and its later collection. */
      if (C?.breakdown && (r.paymentParts?.length || cheque && /^(?:cheque|chèque)$/i.test(r.method) || r.channel === 'delivery' && r.label?.startsWith('Livraison reçue · '))) {
        const sale = r.amountCents == null ? r : { ...r, amount: value / 100 };
        const { amounts, unknown } = C.breakdown([sale], ids, -Infinity, Infinity, T, t, []);
        for (const k in amounts) put(k, ts, cents(amounts[k]));
        if (unknown) put('', ts, cents(unknown));
      } else put(id, ts, value);
    }
    /* Older reversals name the preceding receipt instead of carrying its sale id. */
    for (const a of labels.values()) { if (a.length > 1) a.sort((a, b) => a.ts - b.ts); if (++n % 1024 === 0) yield; }
    function channel(r, ts) {
      if (cheque && r.method === 'cheque') return 'cheque';
      const named = labels.get(r.label);
      return byId.get(String(r.saleId || '')) ?? (named && named[lower(named, ts + 1) - 1]?.id) ?? key(r);
    }
    for (const r of pending) { put(channel(r, +r.ts), +r.ts, -Math.abs(r.amountCents ?? cents(r.amount))); if (++n % 256 === 0) yield; }
    for (const a of buckets.values()) {
      a.sort((a, b) => a.ts - b.ts);
      let sum = 0; for (const x of a) { x.value = sum += x.value; if (++n % 1024 === 0) yield; }
    }
    return { buckets, channel, byId };
  }
  /* Home owns the frame budget. No scheduled work survives its departure. */
  function build(slot, list, b, until, original) {
    if (slot.data) return slot.data;
    if (!slot.work) slot.work = index(list, b, original);
    do {
      const step = slot.work.next();
      if (step.done) { slot.work = null; return slot.data = step.value; }
    } while (until == null || performance.now() < until);
    return null;
  }
  function lower(a, ts) {
    let l = 0, h = a.length;
    while (l < h) { const m = (l + h) >>> 1; if (a[m].ts < ts) l = m + 1; else h = m; }
    return l;
  }
  let book, memo;
  const archive = new Map(), samples = new Map();
  document.addEventListener('kiwi:history-ready', () => {
    memo = null;
    for (const [k, h] of archive) if (h.failed) archive.delete(k);
  });
  /* The historical ring reader returns totals only. Use its same complete raw window
     for the dated bars. Until it arrives the split is unknown, never a row of zeros. */
  function history(from, to, b, until) {
    for (const [k, h] of archive) if (h.from <= from && h.to >= to) {
      if (h.failed && Date.now() - h.at >= 30000) { archive.delete(k); break; }
      if (!h.rows && !h.data) return null;
      const data = build(h, h.rows, b, until); if (!data) return false;
      if (h.rows) { h.rows = null; b.refunds = {}; }
      return data.buckets;
    }
    const k = from + ':' + to, h = { from, to }; archive.set(k, h);
    if (archive.size > 4) archive.delete(archive.keys().next().value);
    const finish = (rows) => {
      if (archive.get(k) !== h) return;
      h.rows = rows; h.failed = !rows; h.at = Date.now();
      if (rows) document.dispatchEvent(new Event('kiwi:history-ready'));
    };
    window.KiwiSalesWindow.fetchRaw(from, to).then(finish, () => finish(null));
    return null;
  }
  function sample(from, to, b) {
    const R = window.KiwiDayReport, C = window.KiwiDemoClock;
    if (!R || !C) return new Map();
    const first = R.businessDay(from), last = R.businessDay(to - 1), key = [first, last, R.dayBounds(first).from, R.dayBounds(last).to].join();
    if (C.ledger && samples.has(key)) return samples.get(key);
    const all = [];
    for (let d = first; d <= last; d = R.shiftDay(d, 1)) for (const r of C.ledger ? C.ledger(d) : C.getDaySales(d)) all.push(r);
    const data = build({}, all, b).buckets;
    if (C.ledger) { samples.set(key, data); if (samples.size > 4) samples.delete(samples.keys().next().value); }
    return data;
  }
  function ledger() {
    const demo = !real(), list = demo ? empty : sales(), back = demo ? empty : refunds(), t = trade(), names = channels(list), ids = names.map((c) => c.id);
    const cut = demo ? null : window.KiwiSalesReconcile?.coverage?.(), scope = [demo, venue(), window.KiwiSales?.scope?.(venue()), t, ids, cut].join('|');
    if (!book || book.scope !== scope || book.list !== list) {
      archive.clear(); samples.clear(); memo = null;
      book = { scope, demo, list, back, ids, cut, t, sales: {}, refunds: {} };
    } else if (book.back !== back) { book.back = back; book.refunds = {}; memo = null; }
    book.names = names; return book;
  }
  function parts(b, from, to, until) {
    if (b.demo) return [[sample(from, to, b), from, to]];
    const out = [];
    if (b.cut != null && from < b.cut) {
      if (!window.KiwiSalesWindow?.fetchRaw) return null;
      const end = Math.min(to, b.cut), old = history(from, end, b, until); if (!old) return old;
      out.push([old, from, end]); from = end;
    }
    if (from < to) {
      const sales = build(b.sales, b.list, b, until); if (!sales) return false;
      out.push([sales.buckets, from, to]);
      if (b.back.length) {
        const original = (r, ts) => {
          const ref = String(r.saleId || '');
          if (ref && !sales.byId.has(ref)) for (const h of archive.values()) if (h.data?.byId.has(ref)) return h.data.channel(r, ts);
          return sales.channel(r, ts);
        };
        const refunds = build(b.refunds, b.back, b, until, original); if (!refunds) return false;
        out.push([refunds.buckets, from, to]);
      }
    }
    return out;
  }
  function amount(parts, id, from, to) {
    let sum = 0, known = false;
    for (const [data, start, end] of parts) {
      const a = data.get(id); if (!a || start >= to || end <= from) continue;
      const l = lower(a, Math.max(start, from)), h = lower(a, Math.min(end, to));
      if (h > l) { known = true; sum += a[h - 1].value - (l ? a[l - 1].value : 0); }
    }
    return known ? sum / 100 : null;
  }
  function split(b, from, to, until) {
    const H = window.KiwiSalesHistory;
    if (!b.demo && !window.KiwiSalesReconcile && H?.channels) {
      if (memo && memo.from === from && memo.to === to) return memo.out;
      const out = H.channels(b.list, b.back, b.ids, from, to, window.KiwiTrades, b.t);
      if (!out.partial) memo = { from, to, out }; return out;
    }
    const data = parts(b, from, to, until), amounts = {};
    if (!data) return { partial: true, busy: data === false };
    for (const id of b.ids) { const v = amount(data, id, from, to); if (v != null) amounts[id] = v; }
    return { amounts, unknown: amount(data, '', from, to) };
  }
  function read(ms) {
    const until = ms == null ? null : performance.now() + ms, b = ledger(), [from, end] = window.KiwiDateRange.bounds(), s = split(b, from, Math.min(end, Date.now() + 1), until);
    if (s.partial) return { known: false, busy: !!s.busy, demo: b.demo, total: 0, list: [] };
    const amounts = s.amounts || {}, list = b.names.map(({ id, label }) => ({ id, label, amount: amounts[id] ?? 0 }));
    return { known: Object.keys(amounts).length > 0, demo: b.demo, total: s.total ?? list.reduce((n, c) => n + cents(c.amount), cents(s.unknown ?? 0)) / 100, list };
  }
  function slice(id, edges) {
    const b = ledger(), to = Math.min(edges[edges.length - 1], Date.now() + 1), data = parts(b, edges[0], to);
    return data && edges.slice(1).map((end, i) => amount(data, id, edges[i], end) ?? 0);
  }
  return Object.freeze({ rows, read, slice, names: () => channels(real() ? sales() : empty), demo: () => !real() });
})();
