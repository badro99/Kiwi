/* Rapports · la démo lue sur ses vrais tickets (29 déc. 2026).
 *
 * L'accueil, Commandes et le Rapport journalier de la démo additionnent les tickets de
 * assets/demoClock.js. Les rapports, eux, inventaient les leurs : 1 576 MAD ici quand l'accueil
 * disait 13 047. Ce fichier rend les mêmes réponses que assets/pages-pro/reports-demo.js (les
 * formes de /api/reports), comptées ticket par ticket : chaque chiffre d'un rapport est une somme
 * de lignes qu'on peut ouvrir dans Commandes. Aujourd'hui s'arrête à l'instant présent, et la
 * veille avec lui, à la même heure.
 *
 * Appelé par reports-demo.js, donc jamais pour un vrai commerce. Sans KiwiDemoClock il rend null. */
(() => {
  'use strict';
  const DAY = 864e5, CUT = 5, r0 = Math.round;
  const WAY = { dining: 'dining', takeaway: 'takeaway', delivery: 'delivery', orderpro: 'OrderPro', counter: 'walkin', cheque: 'walkin', onsite: 'surplace' };
  const ms = (d) => Date.parse(d + 'T00:00:00Z'), add = (d, n) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10), wdOf = (d) => (new Date(ms(d)).getUTCDay() + 6) % 7;
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0), lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const kept = new Map();   /* une journée finie ne change plus : comptée une fois */

  /* Une journée d'un commerce : ses totaux, et les mêmes par heure, article, rayon, vendeur, moyen, canal et client. */
  function tally(shop, day, until) {
    const key = [shop, day, lang()].join(), whole = until === Infinity; if (whole && kept.has(key)) return kept.get(key);
    const DR = window.KiwiDayReport, H = new Map(), hourOf = DR && DR.hourOf && ((ts) => { const q = Math.floor(ts / 9e5); if (!H.has(q)) H.set(q, DR.hourOf(q * 9e5, shop)); return H.get(q); }), t = { day, wd: wdOf(day), cents: 0, n: 0, items: 0, cost: 0, ht: 0, known: 0, by: { hour: {}, item: {}, cat: {}, staff: {}, method: {}, channel: {}, client: {} } };
    const put = (g, k, c, more) => { const x = t.by[g][k] || (t.by[g][k] = { cents: 0, n: 0, qty: 0, cost: 0 }); x.cents += c; x.n += 1; if (more) Object.keys(more).forEach((f) => { x[f] = typeof more[f] === 'number' ? (x[f] || 0) + more[f] : more[f]; }); };
    window.KiwiDemoClock.ledger(day, shop).forEach((r) => {
      if (r.ts > until) return; const c = r0(r.amount * 100), h = hourOf ? hourOf(r.ts) : new Date(r.ts).getUTCHours();
      t.cents += c; t.n += 1; put('hour', h, c); put('staff', r.staff, c); put('method', r.method, c); put('channel', WAY[r.channel] || r.channel, c); if (r.known) { t.known += 1; put('client', r.customer, c); if (!(t.by.client[r.customer].last > r.ts)) t.by.client[r.customer].last = r.ts; }
      const cats = new Set(); r.lines.forEach((l) => { const lc = r0(l.total * 100), cost = r0((l.cost || 0) * 100); t.items += l.qty; t.cost += cost; t.ht += r0(lc / (1 + (l.taxRate || 0) / 100)); put('item', l.name, lc, { qty: l.qty, cost, cat: l.cat }); const first = !cats.has(l.cat); cats.add(l.cat); put('cat', l.cat, lc, { qty: l.qty, cost }); if (!first) t.by.cat[l.cat].n -= 1; });
    });
    if (whole && day < window.KiwiDayReport.today()) kept.set(key, t); return t;
  }
  const merge = (days, g) => { const o = {}; days.forEach((t) => { for (const k in t.by[g]) { const a = t.by[g][k], x = o[k] || (o[k] = { key: k, cents: 0, n: 0, qty: 0, cost: 0 }); x.cents += a.cents; x.n += a.n; x.qty += a.qty; x.cost += a.cost; if (a.cat) x.cat = a.cat; if (a.last && !(x.last > a.last)) x.last = a.last; } }); return o; };
  function totals(days) {
    const f = (k) => days.reduce((n, t) => n + t[k], 0), sales = f('cents'), n = f('n'), items = f('items'), ht = f('ht'), cogs = f('cost');
    return { sales, refunds: 0, refundCount: 0, discounts: 0, tips: 0, tickets: n, gross: sales, net: sales, basket: n ? r0(sales / n) : 0, items, itemsPerTicket: n ? Math.round((items / n) * 10) / 10 : null, detailed: n, knownClients: f('known'),
      cogs, costCoverage: 100, margin: ht - cogs, marginPct: ht > 0 ? Math.round(((ht - cogs) / ht) * 1000) / 10 : null, vat: { ttc: sales, vat: sales - ht, ht, unknown: 0 } };
  }

  /* Où est passé l'argent des ventes : la même addition que functions/api/_reports-money.js, sur les livres du commerce
   * d'exemple qui est ouvert. La marchandise vient des tickets, le loyer et les salaires de la règle de Marge réelle
   * (KiwiCharges), le reste des dépenses que sa page Dépenses montre. Un autre commerce n'a pas ses livres sous la main : rien. */
  const GOODS = ['supplier', 'meat', 'produce', 'grocery', 'drinks'], MONTH = ['rent', 'energy', 'staff', 'taxes'];
  function purse(shop, p, cur, now) {
    const K = window.KiwiCharges, S = window.KiwiStore; if (!K || !S || !window.KiwiVenue || window.KiwiVenue.getVenue() !== shop || !cur.tickets) return null;
    const days = Array.from({ length: p.days }, (_, i) => add(p.fromDay, i)), r = K.result({ days, now }), by = {}, here = K.result({ days: [p.today], now }).perDay || { fixed: 0, staff: 0 };
    /* the shared rule pays nobody before the first sale the till knows, and a sample café has no till: its past months are paid like this one */
    const month = p.today.slice(0, 7), wages = days.reduce((n, d) => (d.slice(0, 7) < month ? n + here.staff / new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate() : n), 0), day = r.perDay && { ...r.perDay, staff: here.staff, perDay: r.perDay.perDay + (r.perDay.staff ? 0 : here.staff / r.perDay.days) };
    ((S.get('expenses', shop) || {}).list || []).forEach((x) => { if (!x.deleted && x.date >= p.fromDay && x.date <= p.toDay) by[x.category] = (by[x.category] || 0) + x.amountCents; });
    const fixed = r0(r.fixed.total * 100), staff = r0((((r.staff || {}).total || 0) + wages) * 100), supplierPaid = GOODS.reduce((n, k) => n + (by[k] || 0), 0), others = Object.keys(by).filter((k) => !GOODS.includes(k) && !MONTH.includes(k)).map((cat) => ({ cat, cents: by[cat] })).sort((a, b) => b.cents - a.cents);
    let shelf = {}; window.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'purse', take: (x) => { shelf = x; } } }));
    /* what comes in on a Tuesday feeds the whole week: only over a month does buying more than was sold say something */
    const purchases = p.days < 28 ? cur.cogs : Math.max(cur.cogs, supplierPaid), expensesTotal = fixed + staff + others.reduce((n, x) => n + x.cents, 0);
    return { sales: cur.net, goodsSold: cur.cogs, stockBought: 0, supplierPaid: p.days < 28 ? 0 : supplierPaid, unexplained: purchases - cur.cogs, purchases, enRoute: 0, stock: shelf.stock || { cents: 0, units: 0, unpriced: 0 }, expensesTotal, fixed, staff, others, owed: shelf.owed || { cents: 0, inCash: 0 }, platforms: { waiting: [], paid: [] },
      cash: cur.net - purchases - expensesTotal, value: null, basis: 'renewed', capital: null, oneDay: p.days === 1, opened: '', today: r.todayShare, perDay: day && day.fixed + day.staff > 0 ? { month: day.month, fixed: r0(day.fixed * 100), staff: r0(day.staff * 100), cents: r0(day.perDay * 100), days: day.days, open: day.open } : null };
  }

  window.KiwiReportTickets = function (st, now, kit) {
    const C = window.KiwiDemoClock, R = window.KiwiDayReport; if (!C || !C.ledger || !R || !R.today) return null;
    const { Words, SITES } = kit, p = kit.period(st, now); if (p.today !== R.today()) return null;
    const anchor = SITES.find((s) => s.merchant === st.anchor) || SITES[0], chosen = st.report === 'sites' || st.site === 'all' ? SITES : [SITES.find((s) => s.merchant === st.site) || anchor];
    /* une période en cours s'arrête à cette heure ; celle d'avant aussi, dans sa propre dernière journée (comme functions/api/_reports-period.js) */
    const span = (shop, from, n) => Array.from({ length: n }, (_, i) => { const d = add(from, i), last = p.live && i === n - 1; return tally(shop, d, last ? now - Math.round((Date.parse(p.toDay) - Date.parse(d)) / DAY) * DAY : d === p.today ? now : Infinity); });
    const per = chosen.map((s) => { const c = span(s.merchant, p.fromDay, p.days), q = span(s.merchant, p.prev.fromDay, p.prev.days); return { site: s, c, q, cur: totals(c), prev: totals(q) }; });
    if (!per.some((x) => x.cur.tickets || x.prev.tickets)) return null;
    const cd = per.flatMap((x) => x.c), qd = per.flatMap((x) => x.q), cur = totals(cd), prev = totals(qd), change = Words.deltaPct;
    const env = { report: st.report, merchant: anchor.merchant, scope: chosen.length > 1 ? 'all' : 'site', site: chosen.length > 1 ? 'all' : chosen[0].merchant, sites: SITES.map((s) => ({ merchant: s.merchant, name: s.name })), demo: true, showCost: true, generatedAt: now,
      period: { preset: p.preset, fromDay: p.fromDay, toDay: p.toDay, days: p.days, live: p.live, today: p.today }, previous: p.prev };
    const page = (rows) => { const o = st.csv ? 0 : st.offset || 0, l = st.csv ? rows.length || 1 : 50; return { rows: rows.slice(o, o + l), page: { offset: o, limit: l, total: rows.length } }; };
    const pair = (g) => { const a = merge(cd, g), b = merge(qd, g); Object.keys(b).forEach((k) => { if (!a[k]) a[k] = { key: k, cents: 0, n: 0, qty: 0, cost: 0, cat: b[k].cat }; }); return Object.values(a).map((x) => ({ ...x, was: b[x.key] || { cents: 0, n: 0, qty: 0 } })).sort((x, y) => y.cents - x.cents); };
    const cells = (L) => L.flatMap((t) => Object.keys(t.by.hour).map((h) => ({ day: t.day, wd: t.wd, hour: +h, c: t.by.hour[h].cents, tickets: t.by.hour[h].n })));
    let data; const k = st.report;
    if (k === 'summary') {
      const dayNet = (L, i) => L.reduce((n, x) => n + (x[i] ? x[i].cents : 0), 0), series = Array.from({ length: p.days }, (_, i) => ({ day: add(p.fromDay, i), net: dayNet(per.map((x) => x.c), i), prevDay: add(p.prev.fromDay, i), prevNet: i < p.prev.days ? dayNet(per.map((x) => x.q), i) : null }));
      let hourly = null, peakHour = null;
      if (p.days === 1) { const a = merge(cd, 'hour'), b = merge(qd, 'hour'); hourly = Array.from({ length: 24 }, (_, i) => (CUT + i) % 24).map((hour) => ({ hour, net: a[hour] ? a[hour].cents : 0, tickets: a[hour] ? a[hour].n : 0, prevNet: b[hour] ? b[hour].cents : 0 })); const top = hourly.reduce((m, x) => (x.net > 0 && (!m || x.net > m.net) ? x : m), null); if (top) peakHour = { hour: top.hour, net: top.net, tickets: top.tickets }; }
      const moves = pair('item').map((x) => ({ name: x.key, delta: x.cents - x.was.cents })).sort((a, b) => b.delta - a.delta), slots = new Map(), last = moves[moves.length - 1];
      [[cd, 1], [qd, -1]].forEach(([L, sign]) => cells(L).forEach((c) => { const q = (p.days % 7 === 0 ? c.wd + ':' : '') + Words.daypart(c.hour); slots.set(q, (slots.get(q) || 0) + sign * c.c); }));
      const slot = (want) => { let best = null; for (const [q, v] of slots) if (want * v > 0 && (!best || want * v > want * best[1])) best = [q, v]; if (!best) return null; const z = best[0].split(':'); return z.length === 2 ? { weekday: +z[0], part: z[1] } : { weekday: null, part: z[0] }; };
      const drivers = { up: moves[0] && moves[0].delta > 0 ? moves[0] : null, down: last && last.delta < 0 ? last : null }, d = { period: p, cur, prev, drivers, slots: { up: slot(1), down: slot(-1) }, peakHour };
      data = { totals: { cur, prev, change: change(cur.net, prev.net) }, series, hourly, peakHour, hoursSoFar: hourly && p.live ? p.cutH : null, drivers, slots: d.slots, money: chosen.length === 1 ? purse(chosen[0].merchant, p, cur, now) : null, perSite: per.map((x) => ({ merchant: x.site.merchant, name: x.site.name, cur: x.cur, prev: x.prev })), headline: Words.summarySentence(d) };
    } else if (k === 'products' || k === 'categories') {
      const rows = pair(k === 'products' ? 'item' : 'cat').map((x) => ({ key: x.key, name: x.key, category: x.cat, sold: x.cents, refunded: 0, refundedQty: 0, net: x.cents, gross: x.cents, qty: x.qty, prevQty: x.was.qty, prevNet: x.was.cents, tickets: x.n, cost: x.cost, share: pct(x.cents, cur.net), change: change(x.cents, x.was.cents) }));
      rows.forEach((r) => { const rate = per[0].site.vat, ht = r.net / (1 + rate / 100); r.margin = r0(ht - r.cost); r.marginPct = ht > 0 ? Math.round(((ht - r.cost) / ht) * 1000) / 10 : null; });
      const mover = rows.filter((r) => r.net > r.prevNet).sort((a, b) => (b.net - b.prevNet) - (a.net - a.prevNet))[0];
      data = { ...page(rows), card: C.card(anchor.merchant), totals: { lines: cur.net, prevLines: prev.net, refunded: 0, unattributed: 0, prevUnattributed: 0, net: cur.net, prevNet: prev.net }, headline: Words.rankingSentence(k, { top: rows[0] && { name: rows[0].name, value: rows[0].net, prev: rows[0].prevNet }, total: cur.net, mover: mover && { name: mover.name, delta: mover.net - mover.prevNet } }) };
    } else if (k === 'staff') {
      const rows = pair('staff').map((x) => ({ id: x.key, name: x.key, unassigned: false, tickets: x.n, sales: x.cents, discounts: 0, refunds: 0, refundCount: 0, tips: 0, prevSales: x.was.cents, prevTickets: x.was.n, basket: x.n ? r0(x.cents / x.n) : 0, share: pct(x.cents, cur.sales), change: change(x.cents, x.was.cents) }));
      data = { rows, totals: { sales: cur.sales }, headline: Words.rankingSentence('staff', { top: rows[0] && { name: rows[0].name, value: rows[0].sales, prev: rows[0].prevSales, basket: rows[0].basket }, total: cur.sales }) };
    } else if (k === 'payments' || k === 'channels') {
      const pay = k === 'payments', V = window.KiwiReportViews, tri = pay ? V.methodTri : V.channelTri, rows = pair(pay ? 'method' : 'channel').map((x) => ({ code: x.key, [pay ? 'method' : 'channel']: x.key, cents: x.cents, count: x.n, prevCents: x.was.cents, prevCount: x.was.n, refunds: 0, share: pct(x.cents, cur.sales), change: change(x.cents, x.was.cents) }));
      data = { rows, totals: { cents: cur.sales, refunds: 0 }, headline: Words.rankingSentence(k, { top: rows[0] && { name: tri(rows[0].code), value: rows[0].cents, prev: rows[0].prevCents }, total: cur.sales }) };
    } else if (k === 'heatmap') {
      const grid = Array.from({ length: 7 }, () => Array(24).fill(0)), occurrences = Array(7).fill(0); cells(cd).forEach((c) => { grid[c.wd][c.hour] += c.c; }); for (let i = 0; i < p.days; i++) occurrences[wdOf(add(p.fromDay, i))]++;
      const byWeekday = grid.map((r) => r.reduce((a, b) => a + b, 0)), byHour = Array.from({ length: 24 }, (_, h) => grid.reduce((a, r) => a + r[h], 0)), total = cur.sales; let peak = null; grid.forEach((row, weekday) => row.forEach((cents, hour) => { if (cents > 0 && (!peak || cents > peak.cents)) peak = { weekday, hour, cents }; }));
      const open = byWeekday.map((v, i) => ({ v: occurrences[i] ? v / occurrences[i] : 0, i })).filter((x) => x.v > 0).sort((a, b) => a.v - b.v);
      data = { grid, byWeekday, byHour, occurrences, peak, total, headline: Words.heatmapSentence({ peak, total, quiet: open.length > 1 ? open[0].i : null }) };
    } else if (k === 'vat') {
      const m = new Map(), was = totals(qd); per.forEach((x) => { const r = m.get(x.site.vat) || { rate: x.site.vat, ht: 0, vat: 0, ttc: 0 }; ['ht', 'vat', 'ttc'].forEach((f) => { r[f] += x.cur.vat[f]; }); m.set(x.site.vat, r); });
      data = { rows: [...m.values()].sort((a, b) => a.rate - b.rate), totals: { ...cur.vat }, prevTotals: { ...was.vat }, headline: Words.vatSentence({ vat: cur.vat.vat, ttc: cur.vat.ttc, unknown: 0 }) };
    } else if (k === 'customers') {
      const rows = pair('client').filter((x) => x.cents).map((x, i) => ({ id: 'demo-' + i, name: x.key, spend: x.cents, tickets: x.n, basket: r0(x.cents / x.n), last: x.last, prevSpend: x.was.cents, prevTickets: x.was.n, change: change(x.cents, x.was.cents), site: 0 })), all = rows.reduce((n, r) => n + r.spend, 0), ten = rows.slice(0, 10).reduce((n, r) => n + r.spend, 0);
      data = { ...page(rows), totals: { tickets: cur.tickets, attributedTickets: cur.knownClients, attributedCents: all, anonymousShare: pct(cur.tickets - cur.knownClients, cur.tickets), topTenCents: ten }, headline: Words.rankingSentence('customers', { top: rows[0] && { name: rows[0].name, value: rows[0].spend, prev: rows[0].prevSpend }, total: cur.sales, topTenShare: all ? (ten / all) * 100 : 0 }) };
    } else if (k === 'margin') {
      const E = window.KiwiChargesEngine, L = { gross: 0, refunds: 0, sales: [], lines: [] };
      per.forEach((x) => x.c.forEach((t) => window.KiwiDemoClock.ledger(t.day, x.site.merchant).forEach((r) => { if (t.day === p.today && r.ts > now) return; L.sales.push({ channel: ({ takeaway: 'emporter', delivery: 'delivery' })[r.channel] || WAY[r.channel] || r.channel, amount: r.amount, orders: 1, fee: 0, l0: L.lines.length, ln: r.lines.length, parts: [{ method: r.method, amountCents: r0(r.amount * 100) }] }); r.lines.forEach((l) => L.lines.push({ itemId: l.name, name: l.name, qty: l.qty, collected: l.total, cost: l.cost || 0 })); L.gross += r.amount; })));
      const one = per.every((x) => x.site.vat === per[0].site.vat), share = one ? 1 / (1 + per[0].site.vat / 100) /* un seul taux : le taux même, pas le rapport de deux montants arrondis */ : cur.vat.ttc > 0 ? cur.vat.ht / cur.vat.ttc : 1, steps = E ? E.steps(E.normalize(kit.CHARGES), { L, netOf: (v) => v * share }) : null;
      data = { steps, prevSteps: null, perSite: [], headline: Words.marginSentence(steps, true) };
    } else if (k === 'kitchen') {
      const own = (f) => cells(per.filter((x) => x.site.merchant === 'cafeAtlas').flatMap((x) => x[f])), fire = [9, 8, 7, 6, 5, 3, 1], names = Object.values(merge(cd, 'item')).sort((a, b) => b.cents - a.cents).slice(0, 7).map((x, i) => [x.key, fire[i]]);
      data = window.KiwiReportKitchen.demo({ c: own('c'), p: own('q') }, names.length ? names : [['·', 1]], kit.rnd, window.KiwiReportViews.channelTri, CUT);
    } else {
      const rows = per.map((x) => ({ merchant: x.site.merchant, name: x.site.name, cur: x.cur, prev: x.prev, change: change(x.cur.net, x.prev.net), share: pct(x.cur.net, cur.net) })), average = { net: r0(cur.net / rows.length), basket: r0(rows.reduce((a, r) => a + r.cur.basket, 0) / rows.length), tickets: r0(cur.tickets / rows.length) };
      rows.forEach((r) => { r.vsAverage = { net: change(r.cur.net, average.net), basket: change(r.cur.basket, average.basket) }; }); const ranked = rows.slice().sort((a, b) => b.cur.net - a.cur.net), mover = rows.filter((r) => r.cur.net > r.prev.net).sort((a, b) => (b.cur.net - b.prev.net) - (a.cur.net - a.prev.net))[0];
      data = { rows, totals: { cur, prev, change: change(cur.net, prev.net) }, average, best: ranked[0].merchant, worst: ranked[ranked.length - 1].merchant, headline: Words.rankingSentence('sites', { top: { name: ranked[0].name, value: ranked[0].cur.net, prev: ranked[0].prev.net }, total: cur.net, mover: mover && { name: mover.name, delta: mover.cur.net - mover.prev.net } }) };
    }
    return { ...env, ...data };
  };
  /* Une année se compte à l'avance, par petits morceaux, pour que son bouton réponde tout de suite. */
  window.KiwiReportTickets.warm = (shop, n, stop) => { let i = 1; const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 1500 }) : (f) => setTimeout(f, 24), step = () => { if (stop() || i > n) return; const t = performance.now(); while (i <= n && performance.now() - t < 5) tally(shop, add(window.KiwiDayReport.today(), -i++), Infinity); idle(step); }; /* jamais pendant que la page arrive */ setTimeout(() => idle(step), 1300); };
})();
