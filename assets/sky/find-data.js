/* Kiwi · what the search knows, under the living sky. No drawing here (find.js draws).
 *
 *   open()          reads the shop: products, people, customers, ways of selling, the last thirty days of tickets
 *   more(ms)        goes on reading, a few milliseconds at a time ; true while something is left to read
 *   time(q)         the day or the days a sentence speaks of, and what is left of the sentence
 *   look(q)         reads in steps, and ends with { period, best, groups } : the answer, then what matches, best first ;
 *                   ask(q) is the same in one go
 *   facts(e, p)     the figures of one product, person, customer or way of selling, added up from the tickets
 *
 * Nothing is estimated. The sample shop has every one of its tickets: its figures are their sum. A real
 * shop's device may hold only a part of them: it is searched, but never added up (whole() is false),
 * and the page that has the full books is offered instead. */
window.KiwiSkyFindData = (function () {
  'use strict';
  const root = document.documentElement, tryIt = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (_) { return d; } };
  const R = () => window.KiwiDayReport, C = () => window.KiwiHomeChannels, whole = () => tryIt(() => C().demo(), false), LAST = 30;
  /* « Thé » is found with « the », « أمس » with « امس » */
  const flat = (s) => String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, (d) => d.charCodeAt(0) & 15).replace(/[\u061c\u200e\u200f]/g, '').normalize('NFD').replace(/[\u0300-\u036f\u0610-\u061a\u0640\u064b-\u065f\u0670]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[\u2018\u2019\u02bc`]/g, "'").replace(/\u0649/g, '\u064a').replace(/\u0629/g, '\u0647').replace(/\s+/g, ' ').trim();

  /* ── when ── */
  const DAYS = [['dimanche', 'sunday', 'الاحد'], ['lundi', 'monday', 'الاثنين'], ['mardi', 'tuesday', 'الثلاثاء'], ['mercredi', 'wednesday', 'الاربعاء'], ['jeudi', 'thursday', 'الخميس'], ['vendredi', 'friday', 'الجمعه'], ['samedi', 'saturday', 'السبت']].map((l) => l.map(flat));
  const MONTHS = [['janvier', 'january', 'يناير'], ['fevrier', 'february', 'فبراير'], ['mars', 'march', 'مارس'], ['avril', 'april', 'ابريل'], ['mai', 'may', 'ماي'], ['juin', 'june', 'يونيو'], ['juillet', 'july', 'يوليوز'], ['aout', 'august', 'غشت'], ['septembre', 'september', 'شتنبر'], ['octobre', 'october', 'اكتوبر'], ['novembre', 'november', 'نونبر'], ['decembre', 'december', 'دجنبر']].map((l) => l.map(flat));
  const VOID = new Set(("de du des la le les l d un une the of a on in vente ventes sale sales combien how much many chiffre total ca pour for et and avec with " + 'مبيعات كم في من').split(' ').map(flat));
  const two = (n) => String(n).padStart(2, '0'), far = (d) => R().shiftDay(R().today(), d);
  function dated(d, m, y) { const t = R().today(), Y = +t.slice(0, 4); let yy = y ? (+y < 100 ? 2000 + +y : +y) : Y; if (m < 1 || m > 12 || d < 1 || d > 31) return ''; let s = `${yy}-${two(m)}-${two(d)}`; if (!y && s > t) s = `${--yy}-${two(m)}-${two(d)}`; const x = new Date(s + 'T12:00:00Z'); return x.getUTCDate() === +d && s <= t && s >= far(-400) ? s : ''; }
  const RULES = [
    [/(^| )(avant[- ]?hier|اول امس)(?= |$)/, () => ({ from: far(-2), key: 'date' })],
    [/(^| )(hier|yesterday|امس)(?= |$)/, () => ({ from: far(-1), key: 'yest' })],
    [/(^| )(aujourd'?(?:hui)?|today|اليوم)(?= |$)/, () => ({ from: far(0), key: 'today' })],
    [/(^| )((?:les )?(?:7|sept) (?:derniers )?jours|(?:cette |la )?semaine|(?:last )?(?:7|seven) days|(?:this )?week|7 ايام|(?:هذا )?(?:الاسبوع|اسبوع))(?= |$)/, () => ({ from: far(-6), to: far(0), key: 'week' })],
    [/(^| )((?:les )?(?:30|trente) (?:derniers )?jours|(?:last )?(?:30|thirty) days|30 يوما?)(?= |$)/, () => ({ from: far(-29), to: far(0), key: 'thirty' })],
    [/(^| )((?:ce |le )?mois(?:-ci)?|(?:this )?month|(?:هذا )?(?:الشهر|شهر))(?= |$)/, () => ({ from: far(0).slice(0, 8) + '01', to: far(0), key: 'month' })],
    [/(^| )(?:le )?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?= |$)/, (m) => ({ from: dated(+m[2], +m[3], m[4]), key: 'date' })]
  ];
  function time(q) {
    const s = flat(q); if (!s) return null; const out = (m, o) => (o && o.from ? { to: o.from, ...o, rest: (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).trim() } : null);
    for (const [re, f] of RULES) { const m = re.exec(s), o = m && out(m, f(m)); if (o) return o; }
    let m = /(^| )(?:le )?(\d{1,2}|1er) ([a-z\u0621-\u064a]{3,})(?: (\d{4}))?(?= |$)/.exec(s); if (m) { const i = MONTHS.findIndex((l) => l.some((x) => x.startsWith(m[3]))), o = i >= 0 && out(m, { from: dated(parseInt(m[2], 10), i + 1, m[4]), key: 'date' }); if (o) return o; }
    m = /(^| )(?:le |on )?([a-z]{4,}|ال[\u0621-\u064a]{3,})(?= |$)/g; let x; while ((x = m.exec(s))) { const i = DAYS.findIndex((l) => l.some((d) => d.startsWith(x[2]) || d + 's' === x[2])); if (i < 0) continue; const now = new Date(far(0) + 'T12:00:00Z').getUTCDay(), o = out(x, { from: far(-((now - i + 7) % 7)), key: 'date' }); if (o) return o; }
    return null;
  }

  /* ── the shop ── */
  let S = null, gen = null;
  const wayName = { cash: { fr: 'Espèces', en: 'Cash', ar: 'نقدًا' }, card: { fr: 'Carte', en: 'Card', ar: 'بطاقة' }, wallet: { fr: 'Virement', en: 'Bank transfer', ar: 'تحويل بنكي' }, cheque: { fr: 'Chèque', en: 'Cheque', ar: 'شيك' }, transfer: { fr: 'Virement', en: 'Bank transfer', ar: 'تحويل' } }, tableWord = 'table t طاوله';
  const make = (g, id, t, o) => ({ g, id, t, s: '', w: 0, ...o, T: flat(t), H: flat([t, o.s, o.x].filter(Boolean).join(' ')) });
  const cents = (v) => Math.round((+v || 0) * 100), plus = (a, b) => (cents(a) + cents(b)) / 100;
  function sales(from) {
    const b = R().dayBounds(from).from; if (whole()) return C().rows(b, R().dayBounds(R().today()).to);
    return tryIt(() => window.KiwiSales.list(window.KiwiVenue.getVenue()), []);
  }
  const ticket = (r) => ({ r, v: Math.abs(+r.amount || 0), ref: String(r.ref || ''), tb: String(r.table || r.tableNo || ''), H: flat([S.names[r.channel], (wayName[r.method] || {})[root.lang] || r.method, r.staff || r.seller, r.known ? r.customer : '', r.label, (r.lines || []).map((x) => x && x.name).join(' '), r.ref].join(' ')) });
  function* read() {
    const from = far(1 - LAST), start = R().dayBounds(from).from, rows = S.rows, P = new Map(), L = S.list, names = S.names; tryIt(() => C().names?.() ?? C().read().list, []).forEach((c) => { names[c.id] = c.label; }); let n = 0;
    const who = new Map(), chan = new Map(), pay = new Map(), cust = new Map(), add = (m, k, v) => { if (!k) return; const x = m.get(k) || { n: 0, v: 0 }; x.n++; x.v = plus(x.v, v); m.set(k, x); };
    let total = 0;
    for (const r of sales(from)) {
      if (++n % 200 === 0) yield;
      if (!r || !(+r.ts >= start)) continue;
      rows.push(r); const id = r.saleId || r.id; if (id != null) S.ids.add(String(id));
      const v = +r.amount || 0; total += cents(v); add(who, r.staff || r.seller, v); add(chan, names[r.channel] ? r.channel : '', v); add(pay, wayName[r.method] ? r.method : '', v); add(cust, r.known ? r.customer : '', v); for (const l of r.lines || []) if (l && l.name) { const f = flat(l.name), x = P.get(f) || { n: l.name, c: l.cat || '', k: 0, v: 0, price: +l.price || 0, photo: l.photo || '' }; x.k += +l.qty || 0; x.v = plus(x.v, l.total); P.set(f, x); }
    }
    if (whole()) S.rank = [...P.values()].sort((a, b) => b.k - a.k || b.v - a.v).map((x) => flat(x.n)); S.all = total / 100;
    /* Tickets can be found before the rest of a large catalogue is ready. */
    for (let i = rows.length - 1; i >= 0; i--) { S.sales.push(ticket(rows[i])); if (++n % 200 === 0) yield; }
    /* what is for sale and has not been sold is found too */
    const kind = tryIt(() => window.KiwiVenue.getVenueType(), '') || 'restaurant', shop = !['restaurant', 'spa', 'hotel'].includes(kind), B = shop && window.KiwiBoutiqueCatalog, cats = {}, put = (name, c, price, raw) => { const f = flat(name); if (!f) return; const x = P.get(f); if (x) { x.raw = x.raw || raw; if (!x.c) x.c = c; if (price) x.price = price; } else P.set(f, { n: String(name), c, k: 0, v: 0, price: +price || 0, photo: raw && typeof raw.photo === 'string' ? '' : '', raw }); };
    tryIt(() => B.listCategories(), []).forEach((c) => { if (c && c.id) cats[c.id] = c.name || ''; });
    for (const p of tryIt(() => B.listProducts(), [])) { if (p && p.name && !p.archived) put(p.name, cats[p.categoryId] || '', p.priceMAD, p); if (++n % 400 === 0) yield; }
    /* the menu of « Tous les plats », the same one: the sample shop has another, that no page shows */
    const N = !shop && window.KiwiMenuStore, M = tryIt(() => N.data(), {}), dish = {}; (M.cats || []).forEach((c) => { if (c) dish[c.id] = c.name || ''; }); let A = tryIt(() => N.items(), []); if (!A.length && !whole() && kind === 'restaurant') A = tryIt(() => window.KiwiMenu.items(), []);
    for (const p of A) { if (p && p.name && !p.archived) put(p.name, dish[p.catId || p.cat || p.category] || '', p.price, p); if (++n % 400 === 0) yield; }
    for (const [f, x] of P) { L.push(make('prod', f, x.n, { s: x.c, price: x.price, k: x.k, w: Math.min(9, x.k / 50), rec: x })); if (++n % 400 === 0) yield; }
    for (const [k, x] of who) { L.push(make('who', k, k, { w: 6, n: x.n, v: x.v, role: '' })); if (++n % 400 === 0) yield; }
    for (const m of tryIt(() => window.KiwiTeam.roster(), [])) { if (m && m.name && !who.has(m.name)) L.push(make('who', m.name, String(m.name).trim(), { s: String(m.role || ''), n: 0, v: 0 })); if (++n % 400 === 0) yield; }
    for (const [k, x] of chan) L.push(make('chan', k, names[k], { w: 7, n: x.n, v: x.v })); for (const [k, x] of pay) { const e = make('pay', k, wayName[k][root.lang] || wayName[k].fr, { w: 3, n: x.n, v: x.v, x: Object.values(wayName[k]).join(' ') }); S.payments.set(k, e); L.push(e); }
    /* the same customers as the Clients page, the sample shop's too (assets/clients-directory.js) */
    let book = null; tryIt(() => document.dispatchEvent(new CustomEvent('kiwi-clients-ask', { detail: { take: (r) => { book = r || []; } } }))); /* that page is not there yet: the book itself */ if (!book) book = tryIt(() => window.KiwiClients.list(), []);
    /* somebody who has tickets and a card is one person, not two; two people with one name keep their own cards */
    const same = new Map(); for (const c of book) { const t = String((c && c.name) || '').trim(); same.set(t, (same.get(t) || 0) + 1); }
    const met = new Set(); for (const c of book) { const t = c && (String(c.name || '').trim() || c.phone), k = t && same.get(t) === 1 && cust.get(t); if (k) met.add(t); if (t) L.push(make('client', k ? t : 'c' + c.id, t, { ...(k ? { n: k.n, v: k.v } : {}), s: [c.phone, c.city].filter(Boolean).join(', '), x: [c.email, String(c.phone || '').replace(/\D/g, '')].join(' '), rec: c })); if (++n % 400 === 0) yield; }
    for (const [k, x] of cust) { if (!met.has(k)) L.push(make('client', k, k, { n: x.n, v: x.v })); if (++n % 400 === 0) yield; }
    /* what an article is now comes from its level, as on its page (page-stock.js answers) */ let shelf = null; tryIt(() => document.dispatchEvent(new CustomEvent('kiwi:levels', { detail: { take: (R) => { shelf = R; } } }))); if (!shelf) shelf = tryIt(() => window.KiwiRestaurantStock.rows(), []); for (const r of shelf) { if (r && r.name) L.push(make('stock', String(r.id || r.name), String(r.name), { rec: r })); if (++n % 400 === 0) yield; }
  }
  function open() { S = { list: [], sales: [], ids: new Set(), payments: new Map(), rows: [], rank: [], names: {}, all: 0, day: R().today() }; gen = read(); return S; }
  function more(ms) { if (!gen) return false; const t = performance.now(); do { if (gen.next().done) { gen = null; return false; } } while (performance.now() - t < ms); return true; }

  /* ── what matches ── */
  function score(e, W) { let t = 0; for (const w of W) { const i = e.T.indexOf(w); let s; if (i === 0) s = 100; else if (i > 0 && /[\s('-]/.test(e.T[i - 1])) s = 74; else if (i > 0 && w.length > 2) s = 40; else if (e.H.includes(w)) s = 16; else return 0; t += s; } return t / W.length + (e.T === W.join(' ') ? 40 : 0) + (e.w || 0); }
  /* Join complete thousands only, before splitting the sentence into words. */
  const amounts = (s) => s.replace(/(^| )(\d{1,3}(?:[ ,٬]\d{3})+)(?=[.,٫]\d{1,2}(?: |$)| |$)/g, (_, space, n) => space + n.replace(/[ ,٬]/g, '')).replace(/٫/g, '.');
  function* tickets(W, p, cap) {
    const numeric = /^\d+(?:[.,]\d{1,2})?$/, num = W.filter((w) => numeric.test(w)).map((w) => ({ text: w, value: cents(w.replace(',', '.')), decimal: /[.,]/.test(w) })), said = W.some((w) => tableWord.split(' ').includes(w)), txt = W.filter((w) => !numeric.test(w) && !tableWord.split(' ').includes(w)), code = txt.filter((w) => /^#?[a-z]?-?\d+$/.test(w)).map((w) => w.replace('#', ''));
    const a = p ? R().dayBounds(p.from).from : 0, z = p ? R().dayBounds(p.to).to : Infinity, out = [], refs = []; let total = 0, n = 0; const src = p && whole() && p.from < far(1 - LAST) ? C().rows(a, z).reverse().map(ticket) : S.sales;
    const amount = (x, q) => q.decimal ? cents(x.v) === q.value : Math.round(x.v) === q.value / 100;
    for (const x of src) { if (++n % 1000 === 0) yield; const ts = +x.r.ts; if (ts >= z) continue; if (ts < a) continue; if (said && !num.length && !x.tb) continue; if (num.length && !num.every((q) => (said ? x.tb === q.text : amount(x, q) || !q.decimal && x.ref.replace(/\D+/g, '') === q.text))) continue; if (txt.length && !txt.every((w) => x.H.includes(w) || code.includes(w) && flat(x.ref).includes(w))) continue; total++; const byRef = num.length && !said && !num.some((q) => amount(x, q)), to = byRef ? refs : out; if (to.length < cap) to.push(byRef ? { ...x, why: x.ref } : x); }
    return { list: out.concat(refs).slice(0, cap), total };
  }
  /* only the best are kept while reading: a shop with a million dishes is searched without ever being sorted */
  function* look(q, extra = [], cap = 40) {
    const query = amounts(flat(q)), p = time(query.replace(/(^| )(\d+)[.](\d{1,2})(?= |$)/g, '$1$2,$3')), W = (p ? p.rest : query).split(' ').filter(Boolean), K = p || W.length > 1 ? W.filter((w) => !VOID.has(w)) : W, G = {}, more = (a, b) => b.s - a.s || (b.e.k || b.e.v || 0) - (a.e.k || a.e.v || 0);
    const hit = (e) => { const s = score(e, K); if (!s) return; const b = G[e.g] = G[e.g] || { n: 0, L: [] }, x = { e, s }; b.n++; if (b.L.length === cap && more(x, b.L[cap - 1]) >= 0) return; let i = b.L.length; while (i > 0 && more(x, b.L[i - 1]) < 0) i--; b.L.splice(i, 0, x); if (b.L.length > cap) b.L.pop(); };
    if (K.length) { extra.forEach(hit); let n = 0; for (const e of S.list) { hit(e); if (++n % 3000 === 0) yield; } }
    let best = null; if (K.length && K.join('').length > 1) for (const g of ['prod', 'who', 'chan', 'client', 'stock', 'pay']) { const x = G[g] && G[g].L[0]; if (x && x.s >= 74 && (!best || x.s > best.s + 4)) best = x; }
    /* the name of a page is a page first */
    const top = Math.max(0, ...['page', 'act'].map((g) => (G[g] && G[g].L[0].s) || 0)); if (best && !p && top > best.s) best = null;
    /* a day alone: what was sold that day */
    const T = K.length || p ? yield* tickets(K, p, 8) : { list: [], total: 0 }, out = Object.entries(G).map(([g, b]) => ({ g, top: b.L[0].s, total: b.n, list: b.L.map((x) => x.e) })); if (T.total) out.push({ g: 'sale', top: K.some((w) => /\d/.test(w)) ? 200 : 20, total: T.total, list: T.list });
    return { period: p, words: K, best: best && best.e, groups: out.sort((x, y) => y.top - x.top) };
  }
  function ask(q, extra, cap) { const it = look(q, extra, cap); let x; do x = it.next(); while (!x.done); return x.value; }

  /* ── figures ── */
  const part = (e, r) => { const v = +r.amount || 0; if (!e) return { k: 1, v }; if (e.g === 'prod') { let k = 0, m = 0; for (const l of r.lines || []) if (l && flat(l.name) === e.id) { k += +l.qty || 0; m = plus(m, l.total); } return k || m ? { k, v: m } : null; } return (e.g === 'who' ? (r.staff || r.seller) === e.id : e.g === 'chan' ? r.channel === e.id : e.g === 'pay' ? r.method === e.id : r.known && r.customer === e.id) ? { k: 1, v } : null; };
  function sum(e, from, to) {
    const a = R().dayBounds(from).from, z = R().dayBounds(to).to, days = [], out = { k: 0, v: 0, n: 0, all: 0, last: 0, days, hours: Array(24).fill(0) }; for (let d = from, i = 0; d <= to && i < 400; d = R().shiftDay(d, 1), i++) days.push({ d, f: R().dayBounds(d).from, k: 0, v: 0 }); let j = 0;
    const src = from >= far(1 - LAST) && S.rows.length ? S.rows : C().rows(a, z); for (const r of src) { const ts = +r.ts; if (ts < a || ts >= z) continue; out.all = plus(out.all, r.amount); const x = part(e, r); if (!x) continue; while (j < days.length - 1 && days[j + 1].f <= ts) j++; while (j > 0 && days[j].f > ts) j--; out.k += x.k; out.v = plus(out.v, x.v); out.n++; out.last = Math.max(out.last, ts); days[j].k += x.k; days[j].v = plus(days[j].v, x.v); const h = Math.max(0, Math.min(23, Math.floor((ts - days[j].f) / 36e5))); out.hours[h] = e && e.g === 'prod' ? out.hours[h] + x.k : plus(out.hours[h], x.v); }
    return out;
  }
  /* the hours the shop really sells at, over the month: every day is drawn on the same ones */
  function open24() { if (S.hours && S.hours.n === S.rows.length) return S.hours; const H = Array(24).fill(0); let d0 = 0, d1 = 0; for (const r of S.rows) { const t = +r.ts; if (!(d0 <= t && t < d1)) { d0 = R().dayBounds(R().businessDay(t)).from; d1 = d0 + 864e5; } H[Math.max(0, Math.min(23, Math.floor((t - d0) / 36e5)))]++; } let a = H.findIndex((v) => v > 0), z = 23 - [...H].reverse().findIndex((v) => v > 0); if (a < 0) { a = 3; z = 18; } S.hours = [a, Math.min(23, Math.max(z, a + 7))]; S.hours.n = S.rows.length; return S.hours; }
  function facts(e, p) {
    if (!whole()) return null; const t = R().today(); if (p) return { p: sum(e, p.from, p.to), rank: 0, of: 0 }; const m = sum(e, far(1 - LAST), t), i = e.g === 'prod' ? S.rank.indexOf(e.id) : -1, tail = (n) => m.days.slice(-n).reduce((o, d) => ({ k: o.k + d.k, v: plus(o.v, d.v) }), { k: 0, v: 0 });
    return { today: tail(1), week: tail(7), month: m, rank: i + 1, of: S.rank.length };
  }
  return { get range() { return window.KiwiDateRange; }, get venue() { return window.KiwiVenue; }, get report() { return window.KiwiDayReport; }, get records() { return window.KiwiSearchRecords; }, flat, time, open, more, look, ask, facts, sum, open24, whole, make, day: far, get shop() { return S; }, get busy() { return !!gen; } };
})();
