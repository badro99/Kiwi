/* Kiwi · the sample shop, as Kiwi AI reads it (assets/sky/ai.js). Never a real shop: open() is only
 * called when nobody's books are on screen.
 *
 * Kiwi AI asks a shop the questions of functions/api/agent/_shop-data.js. Here the answers are added up
 * from the very tickets the sample pages draw (KiwiHomeChannels.rows) and from the sample stock list, so
 * the assistant and the pages can never disagree. The team and its pay, the spending, the fixed charges, what
 * is owed, the cheques and the customers are those the pages show, read where the pages read them. What the
 * sample shop does not hold (who clocked in late, voided tickets) is answered as « nothing yet », never made up.
 *
 * What the visitor teaches it (a goal, a note, the tax questions) lives in this page and dies with it. */
window.KiwiSkyAIShop = (function () {
  'use strict';
  const D = 864e5, PAST = 398, num = (v) => (Number.isFinite(+v) ? +v : 0), cents = (v) => Math.round(num(v) * 100), low = (s) => String(s == null ? '' : s).toLowerCase();
  const R = () => window.KiwiDayReport, at = (day) => R().dayBounds(day).from, move = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * D).toISOString().slice(0, 10);
  const core = (n) => import(new URL('assets/kiwi-ai/core/' + n + '.mjs', document.baseURI).href);
  let memo = {}, days = new Map(), whose = '', born;

  /* one day of tickets, kept: a year of questions reads it once */
  function dayOf(d, now) {
    const t = R().businessDay(now), kept = days.get(d); if (kept && (d < t || kept.till === Math.floor(now / 6e4))) return kept.L;
    const a = at(d), L = window.KiwiHomeChannels.rows(a, at(move(d, 1))).map((r) => ({ ts: r.ts, h: Math.floor((r.ts - a) / 36e5), c: cents(r.amount), tip: cents(r.tip), who: r.staff || '', chan: r.channel || '', method: r.method || '', lines: r.lines || [], id: r.id }));
    days.set(d, { L, till: Math.floor(now / 6e4) }); return L;
  }

  async function open(now = Date.now()) {
    const [{ covers }, { hoursOf, within }] = await Promise.all([core('channel'), core('clock')]);
    const V = window.KiwiVenue.getCurrentVenueData() || {}, id = String(V.id || 'demo'), cutoff = 5, today = R().businessDay(now), first = move(today, -PAST), start = (d) => at(d); if (whose !== id) { whose = id; days = new Map(); memo = {}; born = undefined; }
    const list = (a, b) => { const out = []; for (let d = a < first ? first : a, z = b > today ? today : b; d <= z; d = move(d, 1)) out.push(d); return out; };
    const fits = (x) => { const f = x || {}, C = f.channel != null && covers(f.channel); return (r) => (f.seller == null || r.who === String(f.seller)) && (!C || C.names.includes(r.chan) || C.more && r.chan.startsWith('pf')) && (f.method == null || r.method === String(f.method)) && f.client == null && !(num(f.before) > 0 && r.ts >= num(f.before)); };
    /* add up over days: put(day, hour, ticket) names the drawer and fills it */
    const walk = (from, to, f, each) => { const ok = fits(f); for (const d of list(from, to)) for (const r of dayOf(d, now)) if (ok(r)) each(r, d, (cutoff + r.h) % 24); };
    const KEY = { seller: (r) => r.who, channel: (r) => r.chan, client: () => '', method: (r) => r.method };
    const dishes = () => { const by = new Map(); walk(move(today, -90), today, null, (r) => { for (const l of r.lines) { const x = by.get(l.name) || { id: 'sky-' + by.size, name: l.name, cat: l.cat || '', price: 0, cost: null }; x.price = num(l.price); if (l.qty && l.cost != null) x.cost = Math.round(l.cost / l.qty * 100) / 100; by.set(l.name, x); } }); return [...by.values()]; };
    let menu = null; const all = () => menu || (menu = dishes()), cats = () => [...new Set(all().map((x) => x.cat))].filter(Boolean).map((name, i) => ({ id: 'c' + i, name }));
    const lent = (page, day) => { let x = null; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page, day, take: (v) => { x = v; } } })); return x; };
    const larder = () => { try { return window.KiwiRestaurantStock.rows() || []; } catch (_) { return []; } }, dealer = (s) => String(s || '').split(' · ')[0], shelf = () => larder().map((x) => ({ id: x.id, name: x.name, unit: x.unit, currentStock: num(x.currentStock), parLevel: num(x.parLevel), /* a shop's article is low from its last five on, as its Stock page says */ reorderLevel: num(x.reorderLevel) || (x.retail && num(x.lowAt) ? num(x.lowAt) + 1 : 0), costPerUnit: num(x.costPerUnit) }));
    const crew = () => { const S = new Set(); walk(move(today, -30), today, null, (r) => r.who && S.add(r.who)); return [...S].map((n) => ({ id: n, first: n.split(' ')[0], name: n, job: '', contract: '', from: '', until: '', pay: 0, hourly: 0, week: 44, past: [] })); };
    /* the sellers of the tickets, and everybody the Team page knows with their pay and their hours */
    const folk = () => { const T = lent('staff'); return T && T.members.length ? T : { members: crew(), hours: {}, shifts: {} }; };
    const book = (k) => { try { return window.KiwiStore.get(k, id) || null; } catch (_) { return null; } }, paid = (a, b) => ((book('expenses') || {}).list || []).filter((x) => x && !x.deleted && x.date >= a && x.date <= b);
    const people = () => { let L = null; document.dispatchEvent(new CustomEvent('kiwi-clients-ask', { detail: { take: (v) => { L = v; } } })); return (L || []).map((c) => ({ id: String(c.id), name: c.name || '', phone: c.phone || '', visits: num(c.visits), cents: cents(c.spend), first: c.firstSeen == null ? null : now - num(c.firstSeen) * D, last: c.last == null ? null : now - num(c.last) * D, consent: c.consent === false ? 0 : 1, points: num(c.points) })); };
    /* what the shop costs to run over these days: the very count of the Margins page */
    const running = async (a, b) => {
      const { CHARGE_CAT, GOODS_CATS } = await import(new URL('assets/expenses/engine.js', document.baseURI).href), born1 = await shop.firstDay(), r = window.KiwiCharges.result({ days: list(a, b), now, sold: born1 ? [{ ts: at(born1), amount: 1 }] : [] }), by = new Map(), put = (k, v) => { if (v > 0) by.set(k, (by.get(k) || 0) + v); };
      for (const l of (r.fixed && r.fixed.lines) || []) put(CHARGE_CAT[l.cat] || 'other', cents(l.amount)); const team = r.staff ? cents(r.staff.total) : 0; put('staff', team); const L = [...by].map(([cat, c]) => ({ cat, cents: c })).sort((x, y) => y.cents - x.cents);
      return { list: L, total: L.reduce((n, x) => n + x.cents, 0), goods: paid(a, b).filter((x) => GOODS_CATS.includes(x.category)).reduce((n, x) => n + x.amountCents, 0), fixed: r.fixed ? cents(r.fixed.total) : 0, staff: team, extras: { total: 0 } };
    };
    /* the invoices still to be paid: the sample register of the Invoicing page, read by its own module and never written */
    const unpaid = async () => {
      const [{ createTransport }, { owing }] = await Promise.all([import(new URL('assets/invoicing/transport.js', document.baseURI).href), core('owing')]), get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, shift = (n, from) => move(from || today, n);
      const computeTotals = (L) => { const by = new Map(); let ht = 0; for (const l of L) { const v = Math.round(num(l.qty) * num(l.unitHT) * (1 - num(l.discountPct) / 100)); ht += v; by.set(l.vatRate, (by.get(l.vatRate) || 0) + v); } const vat = [...by].reduce((n, [rate, v]) => n + Math.round(v * rate / 100), 0); return { htCents: ht, vatCents: vat, ttcCents: ht + vat }; };
      const T = createTransport({ TYPES: ['invoice', 'quote', 'credit_note'], computeTotals, getSeller: () => ({ name: V.name || '' }), iceProblem: () => '', lsGet: get, lsSet: () => true, merchantSlug: () => '', ownData: () => false, shift, today: () => today, venueId: () => String(window.KiwiVenue.getVenue() || 'demo') });
      const r = await T.api('GET', { type: 'invoice' }); return owing((r.docs || []).filter((d) => d.status === 'issued' && d.balanceCents > 0).map((d) => ({ source: 'invoice', key: 'facture:' + d.id, name: d.customer.name || '', phone: d.customer.phone || '', owedCents: d.balanceCents, pieces: [{ cents: d.balanceCents, day: d.issueDate }] })));
    };
    const none = async () => [], holiday = (d) => { try { return window.KiwiMoroccoCalendar.isHoliday(d); } catch (_) { return false; } };

    const shop = {
      merchant: id, name: V.name || '', type: V.type || '', city: V.location || '', plan: 'pro', country: 'MA', currency: 'MAD', zone: 'Africa/Casablanca', cutoff, now, today, flags: {},
      hour: Math.floor((now - at(today)) / 36e5) + cutoff, minute: Math.floor(((now - at(today)) % 36e5) / 6e4), calendar: { features: (d) => ({ holiday: holiday(d) ? 'national' : null, ramadan: null }), nextRamadan: () => null },
      start, businessDay: (ts) => R().businessDay(ts), hm: (ts) => { const m = Math.floor((ts - at(R().businessDay(ts))) / 6e4) + cutoff * 60; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; },
      async tickets({ from, to, by, filter }) {
        const M = new Map(), k = by && KEY[by]; walk(from, to, filter, (r, day, hour) => { const key = day + hour + (k ? '\u0000' + k(r) : ''), x = M.get(key) || { ...(k ? { k: k(r), nm: by === 'seller' ? r.who : '' } : {}), day, hour, h: Math.floor(r.ts / 36e5), n: 0, pos: 0, nref: 0, neg: 0, disc: 0, tips: 0 }; if (r.c < 0) { x.nref++; x.neg -= r.c; } else { x.n++; x.pos += r.c; x.tips += r.tip; } M.set(key, x); }); return [...M.values()];
      },
      async topTickets({ from, to, filter, days: only, hours }) {
        const H = hours && hoursOf(hours), W = H && within(H, cutoff), L = []; walk(from, to, filter, (r, day, hour) => { if (r.c > 0 && (!only || only.includes(day)) && (!W || W(hour))) L.push({ cents: r.c, ts: r.ts, day, nm: r.who }); }); return L.sort((a, b) => b.cents - a.cents || b.ts - a.ts).slice(0, 5);
      },
      async lines({ from, to, by = 'item', time = false, item, cat, filter }) {
        const M = new Map(); walk(from, to, filter, (r, day, hour) => {
          const seen = new Set(); for (const l of r.lines) {
            if (item && low(l.name) !== low(item) || cat && low(l.cat) !== low(cat)) continue; const k = by === 'cat' ? l.cat || '' : by === 'seller' ? r.who : by === 'channel' ? r.chan : by === 'variant' ? l.name + '\u001f\u001f' + l.name : l.name, key = time ? k + '\u0000' + day + hour : k, x = M.get(key) || { k, cat: l.cat || '', id: '', ...(by === 'seller' ? { nm: r.who } : {}), ...(time ? { day, hour, h: Math.floor(r.ts / 36e5) } : {}), q: 0, net: 0, cost: 0, costed: 0, tickets: 0, loose: 0 };
            x.q += num(l.qty); x.net += cents(l.total); if (l.cost != null) { x.cost += cents(l.cost); x.costed += cents(l.total); } if (!seen.has(key)) { seen.add(key); x.tickets++; } M.set(key, x);
          }
        }); return [...M.values()];
      },
      async lastSold(names) { const left = new Map(names.map((n) => [low(n), n])), out = new Map(); for (let d = today; d >= first && left.size; d = move(d, -1)) for (const r of dayOf(d, now)) for (const l of r.lines) { const n = left.get(low(l.name)); if (n) { out.set(n, d); left.delete(low(l.name)); } } return out; },
      async methods({ from, to, time = false, filter }) { const M = new Map(); walk(from, to, filter, (r, day, hour) => { const key = r.method + (time ? day + hour : ''), x = M.get(key) || { k: r.method, ...(time ? { day, hour } : {}), cents: 0, n: 0, back: 0 }; if (r.c < 0) x.back -= r.c; else { x.cents += r.c; x.n++; } M.set(key, x); }); return [...M.values()].sort((a, b) => b.cents - a.cents); },
      /* the day of its first ticket: a shop that has sold nothing has no past, and nothing is forecast for it */
      firstDay: async () => { if (born === undefined) { born = null; for (let d = first; d <= today; d = move(d, 1)) if (dayOf(d, now).length) { born = d; break; } } return born; }, voids: none, sellers: async () => crew().map((x) => x.name),
      doc: async (f) => (f === 'stock' ? { items: shelf() } : f === 'costs' ? { recipes: {} } : f === 'charges' ? book('charges') : null),
      menu: async () => ({ cats: cats(), items: all().map((x) => ({ id: x.id, name: x.name, catId: (cats().find((c) => c.name === x.cat) || {}).id, price: x.price, avail: true })), old: [] }), catalog: async () => null,
      unitCosts: async () => ({ id: {}, name: Object.fromEntries(all().filter((x) => x.cost != null).map((x) => [low(x.name), x.cost])) }), vat: async () => ({ rate: 10, included: true, periods: [] }),
      team: async () => ({ ...folk(), left: [] }), payRule: (...a) => window.KiwiPayRule.payrollFigures(...a), onShift: async () => { const T = folk(), S = (m) => (T.shifts[m.id] || {})[today] || {}; return { used: true, rows: T.members.filter((m) => m.on && S(m).start).map((m) => ({ id: m.id, since: at(today) + ((+S(m).start.slice(0, 2) + 24 - cutoff) % 24 * 60 + +S(m).start.slice(3)) * 6e4, paused: false })) }; }, punches: async () => null, tables: async () => null,
      /* yesterday's till and today's, event by event, with the gap the day's report finds */
      drawer: async () => [move(today, -1), today].flatMap((d) => {
        const s = lent('day', d); if (!s || !s.openedAt) return []; const e = (event_type, ts, more) => ({ terminal_id: 'till', session_id: d, event_type, occurred_ts: ts, ...more }), out = [e('open', s.openedAt, { expected_cents: cents(s.openingFloat) }), ...(s.cashMovements || []).map((m) => e('movement', m.ts, { movement_kind: m.type === 'in' ? 'in' : 'out', movement_amount_cents: cents(m.amount) }))];
        if (s.closedAt) { const c = R().build({ day: d, sales: window.KiwiDemoClock.getDaySales(d), session: s, store: {}, source: 'dashboard' }).cash || {}; out.push(e('close', s.closedAt, { counted_cents: c.counted == null ? null : cents(c.counted), gap_cents: c.ecart == null ? null : cents(c.ecart) })); } return out;
      }),
      cashSince: async (ts) => { let sales = 0, tips = 0; walk(R().businessDay(ts), today, { method: 'cash' }, (r) => { if (r.ts >= ts) { sales += r.c; tips += r.tip; } }); return { sales, refunds: 0, tips }; },
      spent: async (a, b) => paid(a, b), bills: async (a, b) => paid(a, b), byCheque: none, overheads: running,
      charges: async (month) => { const E = window.KiwiChargesEngine; return E.normalize(book('charges') || {}).lines.map((l) => ({ name: l.label || '', cat: l.cat, freq: l.freq, cents: Math.round(E.monthlyOf(l, month) * 100) })).filter((l) => l.cents > 0); },
      /* what the pages show as owed and as still to be cashed is what the assistant counts */
      owed: async () => lent('debts') || { list: [], waiting: 0 },
      cheques: async () => (lent('cheques') || []).filter((c) => /^(received|deposited|issued|rejected|in_litigation)$/.test(c.status)).map((c) => ({ id: c.id, given: c.direction === 'issued', cents: c.amountCents, date: c.dueDate || c.receptionDate, status: c.status, lcn: c.kind === 'lcn', number: c.number, bank: c.direction === 'issued' ? c.bank : c.drawerBank, name: c.partyName || c.drawerName })).filter((c) => c.cents > 0 && c.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.cents - a.cents)),
      suppliers: async () => [...new Set(larder().map((x) => dealer(x.supplier)))].filter(Boolean).map((name) => ({ id: name, name, phone: '', ice: '', terms_days: 0 })),
      purchases: async () => larder().filter((x) => x.supplier).map((x) => ({ item_id: x.id, label: x.name, unit: x.unit, supplier: dealer(x.supplier), supplier_id: dealer(x.supplier), unit_cents: cents(x.costPerUnit), qty: 0, ts: at(move(today, -1)), day: move(today, -1) })),
      clients: async () => people(), carnets: () => [], debtorNames: none, debtors: () => unpaid(), written: async () => new Map(), memo: async () => memo,
    };
    return shop;
  }

  /* the same days, read ahead between two pictures; another shop starts again from nothing */
  /* All at once, its calculations hold the page for a third of a second, just when someone presses something: they come one by
     one, each in a moment of its own, the ones the others lean on first. A name that has moved is simply passed over. */
  const ONE = 'read/numbers read/norm channel clock period read/given read/goods read/words read/names match house count split crew sizes sales portions items spent-on read/spent money ahead journal law-notes tax-ma tax-year vat-bills tax owed visits people extra-hours do how lead/figures brief memory tools home known sheet files-lists files'.split(' ');
  async function warm(calmly) {
    for (const n of ONE) { await new Promise(calmly); await core(n).catch(() => {}); }
    await Promise.all(['channel', 'clock', 'tools', 'home', 'known', 'do', 'files', 'sales'].map(core)); const now = Date.now(), V = window.KiwiVenue.getCurrentVenueData() || {}, id = String(V.id || 'demo'); if (whose !== id) { whose = id; days = new Map(); memo = {}; born = undefined; }
    let d = R().businessDay(now), n = PAST; const step = (idle) => { if (whose !== id) return; do { dayOf(d, now); d = move(d, -1); } while (--n > 0 && idle.timeRemaining() > 4); if (n > 0) calmly(step); else ahead(calmly); }; calmly(step);
  }
  /* the first screen, worked out before it is asked for; used only if not one ticket has come since */
  let ready = null; const lang2 = () => (document.documentElement.lang || 'fr').slice(0, 2), sign = (l) => { const now = Date.now(), d = R().businessDay(now); return [String((window.KiwiVenue.getCurrentVenueData() || {}).id || 'demo'), l, d, dayOf(d, now).length].join('|'); };
  function ahead(calmly) { const l = lang2(), k = sign(l), m = memo; if (ready && ready.k === k && ready.m === m) return; calmly(async () => { ready = null; const r = await call([{ name: 'home' }, { name: 'words' }], l, calmly); if (sign(l) === k && memo === m) ready = { k, m, r }; }); }

  /* what the server does with a list of questions (functions/api/agent/_door.js › lookup) */
  /* worked out ahead, each thing the shop is asked waits for a moment when nothing moves; asked for by someone, it answers at once */
  const gentle = (shop, calmly) => Object.fromEntries(Object.entries(shop).map(([k, f]) => [k, typeof f === 'function' && f.constructor.name === 'AsyncFunction' ? async (...a) => { await new Promise(calmly); return f(...a); } : f]));
  async function call(calls, lang, calmly) {
    if (ready && calls.length === 2 && calls[0].name === 'home' && calls[1].name === 'words' && ready.m === memo && ready.k === sign(lang)) return structuredClone(ready.r);
    const [T, H, K, N, F, S] = await Promise.all(['tools', 'home', 'known', 'do', 'files', 'sales'].map(core)), own = await open(), shop = calmly ? gentle(own, calmly) : own, out = [], l = lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang;
    for (const c of calls) {
      const n = c.name || c[0], a = c.args || c[1] || {}; try {
        out.push(n === 'now' ? await N.now(shop, a.ids) : n === 'words' ? { card: (await K.words(shop, {}, lang)).card, args: {} } : n === 'home' ? await H.home(shop, l) : n === 'file_data' ? { file: await F.fileData(shop, a, lang) } : await T.runTool(shop, n, T.cleanArgs(n, a), lang));
      } catch (e) { if (!(e instanceof S.Ask)) console.warn('kiwi ai sample', n, e); out.push({ ask: e.code || 'failed', info: e.info }); }
    }
    return out;
  }

  /* a goal, a reminder, a note, the tax questions: the same drawers as functions/api/agent/save.js, kept in this page */
  const put = (L, id, row) => [...(L || []).filter((x) => x.id !== id), ...(row ? [row] : [])], KEEP = {
    goal: (b) => { const g = { ...memo.goals }; if (b.amount == null) delete g[b.month]; else g[b.month] = { amount: Math.round(+b.amount), at: Date.now() }; memo = { ...memo, goals: g }; },
    reminder: (b) => { const was = (memo.reminders || []).find((x) => x.id === b.id); memo = { ...memo, reminders: put(memo.reminders, b.id, b.off ? null : { ...was, id: b.id, ...(b.text != null ? { text: String(b.text).slice(0, 200), day: b.day } : {}), done: b.done === true, at: Date.now() }) }; },
    note: (b) => { memo = { ...memo, notes: put(memo.notes, b.id, b.off ? null : { id: b.id, text: String(b.text || '').slice(0, 200), at: Date.now() }) }; },
    tax: (b) => { const t = { ...memo.tax }; for (const [k, v] of Object.entries(b.answers || {})) if (v === null) delete t[k]; else t[k] = v; memo = { ...memo, tax: { ...t, at: Date.now() } }; },
    filed: (b) => { const f = { ...memo.filed }; if (b.off) delete f[b.id]; else f[b.id] = { at: Date.now(), amount: num(b.amount), credit: num(b.credit) }; memo = { ...memo, filed: f }; },
  };
  const W = { fr: 'Je n’ai pas de réponse calculée pour cette question. Dans cette boutique d’essai, je réponds avec les calculs de Kiwi, sans IA. Essayez\u00a0: «\u00a0combien hier\u00a0?\u00a0», «\u00a0mes meilleurs plats\u00a0» ou «\u00a0qui vend le plus\u00a0?\u00a0».', en: 'I have no worked-out answer to that one. In this sample shop I answer with Kiwi’s own calculations, without AI. Try “how much yesterday?”, “my best dishes” or “who sells the most?”.', ar: 'ليس عندي جواب محسوب لهذا السؤال. في هذا المتجر التجريبي أجيب بحسابات كيوي، بدون ذكاء اصطناعي. جرّب: «كم بعت أمس؟» أو «أفضل أطباقي» أو «من يبيع أكثر؟».' };
  /* nothing leaves this page: every door of the assistant is answered here */
  async function fetched(url, init) {
    const p = new URL(url, location.href).pathname, b = (() => { try { return JSON.parse(init.body); } catch (_) { return {}; } })(), json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    if (p.endsWith('/agent/save')) { if (!KEEP[b.op]) return json({ ok: false, error: 'demo' }, 403); KEEP[b.op](b); return json({ ok: true, memo }); }
    if (p.endsWith('/ai/chat')) return new Response(`data: ${JSON.stringify({ text: W[b.lang] || W.fr })}\ndata: ${JSON.stringify({ done: true })}\n`, { headers: { 'content-type': 'text/event-stream' } });
    return json({ ok: false, error: 'demo' }, 503);
  }
  return Object.freeze({ open, call, warm, ahead, fetch: fetched });
})();
