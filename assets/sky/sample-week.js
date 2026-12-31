/* Kiwi · the sample shops have a week behind them and one ahead.
 *
 * The café's team is on the planning and has worked its shifts, its suppliers have been paid, its rent is known and
 * tonight's tables are booked: what these pages say agrees with what the tickets sell (the purchases of a week are what
 * its dishes cost, sample.js). Written through each page's own store, then left alone: a line someone adds, moves or
 * erases stays as they left it until the next day. Local sample only, never in a real shop. */
(() => {
  'use strict';
  const root = document.documentElement; if (!root.classList.contains('kiwi-local-demo')) return;
  const SHOP = 'cafeAtlas', KEY = 'kiwiSkySampleWeek4', DAY = 864e5, W = window, store = () => W.KiwiStore, shop = () => W.KiwiVenue && W.KiwiVenue.getVenue(), here = () => store() && shop() && !W.KiwiEnv.isReal();
  const n = () => ({ en: 1, ar: 2 })[root.lang] || 0, iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  /* the working day starts at five */
  const today = () => { const H = W.KiwiHours, t = Date.now(), d = new Date((H && H.wall ? +H.wall(t) : t) - 5 * 36e5); d.setHours(12, 0, 0, 0); return d; }, plus = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x; }, at = (d, h) => { const x = new Date(d); x.setHours(Math.floor(h), Math.round(h % 1 * 60), 0, 0); return +x; },
    /* the same hour on the clock of the shop, wherever this screen is */ shopAt = (d, h) => { const t = at(d, h), H = W.KiwiHours, w = H && H.wall ? +H.wall(t) : t; return t - (w - t); };
  /* the same day always gives the same figure */
  const roll = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const mine = (x) => String(x.id).startsWith('smp-'), theirs = (L) => (Array.isArray(L) ? L : []).filter((x) => !mine(x));

  /* ── the team: early, middle or late, and one day of rest each ── */
  const TURNS = [['09:00', '16:00'], ['10:00', '17:00'], ['17:00', '00:00'], ['11:00', '18:00'], ['08:00', '15:00'], ['17:00', '00:00'], ['16:00', '23:00'], ['07:00', '14:00']], hour = (t) => +t.slice(0, 2) + t.slice(3) / 60;
  /* asked each time a team is first met: assets/team/member-state.js */
  let met = null;
  function team(R, key) {
    met = { R, key }; const P = W.KiwiPlanningCore, M = R.byVenue[key]; if (!P || !M || !M.length || !here()) return;
    const now = today(), monday = plus(now, -((now.getDay() + 6) % 7)), S = R.shiftsByVenue[key] = {}, H = R.hoursByVenue[key] = {}, clock = (Date.now() - shopAt(now, 0)) / 36e5;
    M.forEach((m) => { if (m.endDate && m.endDate < iso(plus(now, 60))) m.endDate = iso(plus(now, 150)); });
    /* who sells is on the planning at those very hours, and rests on a day that is neither today nor yesterday */
    const rota = W.KiwiDemoClock && W.KiwiDemoClock.rota ? W.KiwiDemoClock.rota(shop()) : [], hh = (h) => String(h % 24).padStart(2, '0') + ':00', wd = (now.getDay() + 6) % 7;
    /* all of last month too: its hours are asked for as often as this one's */ const back = Math.round((monday - new Date(now.getFullYear(), now.getMonth() - 1, 1, 12)) / DAY);
    M.forEach((m, i) => { const r = rota.findIndex((x) => x[0] === `${m.firstName} ${m.lastName}`), t = r < 0 ? TURNS[i % TURNS.length] : [hh(rota[r][1]), hh(rota[r][2])], rest = r < 0 ? [0, 1, 2, 3, 1, 0, 2, 3][i % 8] : (wd + 1 + r) % 7, long = (hour(t[1]) || 24) - hour(t[0]); S[m.id] = {}; H[m.id] = {};
      for (let k = -Math.max(35, back); k < 14; k++) { const d = plus(monday, k), day = iso(d), off = (d.getDay() + 6) % 7 === rest; S[m.id][day] = off ? { off: true } : { start: t[0], end: t[1] };
        if (d <= now) H[m.id][day] = off ? 0 : day === iso(now) ? Math.max(0, Math.min(long, Math.round((clock - hour(t[0])) * 2) / 2)) : long + [0, 0, 0, .5, -.5][Math.floor(roll(day + i) * 5)]; } });
    const week = [0, 1, 2, 3, 4, 5, 6].map((k) => iso(plus(monday, k))); try { const r = P.publish(R.planningByVenue[key] || P.blank(), S, week, M, new Date(+shopAt(plus(monday, -4), 18)).toISOString()); if (r && r.planning && r.ok !== false) R.planningByVenue[key] = r.planning; } catch (_) { /* stays a draft */ }
  }

  /* the same people for whoever counts them on their own (Kiwi AI): a name, a trade, a pay, their hours. Never a code nor a number to call */
  const staff = () => {
    try { W.KiwiTeam.ready(); } catch (_) { return null; } const R = met && met.R, now = W.KiwiTeam.roster(), key = R && now.length && Object.keys(R.byVenue).find((k) => (R.byVenue[k] || []).some((m) => m.id === now[0].id)); if (!key) return null;
    const on = new Map(now.map((x) => [x.id, x.status])), full = (m) => `${m.firstName || ''} ${m.lastName || ''}`.trim(), by = (T) => Object.fromEntries(R.byVenue[key].map((m) => [full(m), (T || {})[m.id] || {}]));
    return { members: R.byVenue[key].map((m) => ({ id: full(m), first: m.firstName || '', name: full(m), job: m.function || '', contract: m.contract || '', from: m.startDate || '', until: m.endDate || '', pay: +m.baseSalary || 0, hourly: +m.hourlyRate || 0, week: +m.contractHours || 44, past: [], on: /^on-/.test(on.get(m.id) || '') })), hours: by(R.hoursByVenue[key]), shifts: by(R.shiftsByVenue[key]) };
  };

  /* ── what the café buys: who comes on which day (0 is Sunday), what it costs, how it is paid ── */
  /* a week of deliveries is what the dishes of a week take, supplier by supplier: the storeroom below is counted from the very recipes */
  const BUYS = [['Boucherie Errazi', 'meat', [2, 5], 7230, 'transfer', 0, '09h', 'mardi · vendredi'], ['Volailles Atlas', 'meat', [1, 4], 8900, 'cheque', 0, '08h', 'lundi · jeudi'], ['Marché Central Port', 'supplier', [5], 480, 'cash', 0, '06h', 'vendredi'], ['Marché de gros Inezgane', 'produce', [1, 3, 5], 1860, 'cash', 0, '06h', 'lundi · mercredi · vendredi'], ['Fruits Premium', 'produce', [2, 5], 320, 'transfer', 0, '11h', 'mardi · vendredi'], ['Métro Casablanca', 'grocery', [4], 4170, 'card', 20, '14h', 'jeudi · 14h'], ['Centrale Danone', 'grocery', [1, 4], 1120, 'transfer', 20, '07h', 'lundi · jeudi'], ['Avicole Atlas', 'grocery', [1, 4], 1730, 'cheque', 0, '08h', 'lundi · jeudi'], ['Minoterie Lazaar', 'grocery', [4], 360, 'transfer', 0, '10h', 'hebdomadaire'], ['Huileries Sefrioui', 'grocery', [2], 3670, 'transfer', 10, '15h', 'hebdomadaire'], ['Bakery El Ouafy', 'grocery', [1, 3, 5], 1290, 'cash', 0, '07h', 'lundi · mercredi · vendredi'], ['NABC', 'drinks', [5], 3190, 'cheque', 20, '13h', 'hebdomadaire'], ['Sidi Ali Distributeur', 'drinks', [3, 6], 1350, 'transfer', 20, '11h', 'bi-hebdomadaire'], ['Épices Bab Marrakech', 'grocery', [6], 450, 'cash', 0, '10h', 'hebdomadaire'], ['Coopérative Taliouine', 'grocery', [3], 610, 'transfer', 0, '12h', 'hebdomadaire'], ['Thé Asma', 'grocery', [1], 520, 'transfer', 20, '09h', 'hebdomadaire'], ['Atlas Hygiène', 'hygiene', [5], 640, 'card', 20], ['Emballages du Maarif', 'packaging', [1], 720, 'card', 20]];
  const bare = (t) => String(t).toLowerCase().replace(/[^\p{L}]/gu, ''), from = (name) => BUYS.find((b) => bare(name).startsWith(bare(b[0]))), bought = () => ((store().get('expenses', SHOP) || {}).list || []).filter((x) => mine(x) && (from(x.supplier) || [])[6]);
  function expenses() {
    const now = today(), first = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12), L = []; for (let d = first; d <= now; d = plus(d, 1)) BUYS.forEach(([supplier, category, on, sum, method, vat], i) => { if (!on.includes(d.getDay()) || (iso(d) === iso(now) && Date.now() < shopAt(now, 9))) return; const day = iso(d), cents = Math.round(sum * (.9 + roll(day + supplier) * .2) / 5) * 500; L.push({ id: `smp-${day}-${i}`, date: day, amountCents: cents, category, method, supplier, note: '', vatCents: Math.round(cents * vat / (100 + vat)), source: 'manual', /* the market gives no receipt every time */ receiptKey: method === 'cash' && roll(day + supplier + 'r') < .22 ? '' : 'sample', createdAt: shopAt(d, 8.5 + i / 4), updatedAt: shopAt(d, 8.5 + i / 4) }); });
    const doc = store().get('expenses', SHOP) || {}; store().set('expenses', SHOP, { ...doc, list: [...theirs(doc.list), ...L] });
  }
  /* The cheques: the very purchases paid that way, cashed ten days after they are signed, and three companies that ate here
     and paid by cheque. Kept while the page is open, so one that is deposited stays deposited. */
  let slips = null; const slip = (o) => { const x = { kind: 'cheque', direction: 'received', status: 'received', bank: '', drawerBank: '', drawerName: o.partyName, depositDate: '', settleDate: '', depositSlip: '', partyType: 'customer', partyId: 'n:' + bare(o.partyName), note: '', source: 'dashboard', debtOpen: false, createdBy: 'Rachid', ...o }; x.history = [{ action: 'create', from: '', to: x.direction === 'issued' ? 'issued' : 'received', date: x.receptionDate, actor: x.createdBy, reason: '' }]; if (x.depositDate) x.history.push({ action: 'move', from: 'received', to: 'deposited', date: x.depositDate, actor: x.createdBy, reason: '' }); if (x.settleDate) x.history.push({ action: 'move', from: x.direction === 'issued' ? 'issued' : 'deposited', to: x.status, date: x.settleDate, actor: x.createdBy, reason: '' }); return x; };
  function cheques() {
    if (slips) return slips; const now = today(), day = (k) => iso(plus(now, k)), num7 = (s) => String(1e6 + Math.floor(roll(s) * 9e6)).slice(0, 7);
    /* a delivery still owed has no cheque yet */ const open = new Set(TERMS.flatMap((t) => unpaid(t).map((x) => x.id)));
    const paid = ((store().get('expenses', SHOP) || {}).list || []).filter((x) => mine(x) && x.method === 'cheque' && !open.has(x.id)).map((x) => { const due = iso(plus(new Date(x.date + 'T12:00:00'), 10)), gone = due < day(0); return slip({ id: 'smp-chq-' + x.id.slice(4), direction: 'issued', status: gone ? 'debited' : 'issued', amountCents: x.amountCents, number: num7(x.id), partyType: 'supplier', partyName: x.supplier, drawerName: '', bank: 'Attijariwafa bank', receptionDate: x.date, dueDate: due, settleDate: gone ? due : '' }); });
    const got = [['Agence Zellige', 184000, -9, -1, 'CIH Bank'], ['Cabinet Bennis', 236000, -4, 6, 'Banque Populaire'], ['Studio Medina', 142500, -21, -12, 'Bank of Africa']].map(([partyName, amountCents, a, d, drawerBank], i) => slip({ id: 'smp-chq-in-' + i, partyName, amountCents, number: num7(partyName), drawerBank, receptionDate: day(a), dueDate: day(d), ...(i === 2 ? { status: 'collected', bank: 'Attijariwafa bank', depositDate: day(-12), settleDate: day(-10), depositSlip: 'BR-' + day(-12).replace(/-/g, '') } : {}) }));
    const all = [...got, ...paid.sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1))]; /* asked before the purchases are there: not the whole list yet */ if (paid.length) slips = all; return all;
  }
  /* What is still owed: those very deliveries, for the suppliers one pays later. The last ones are not paid yet, and one
     bill of drinks is a week late, as in life. */
  const TERMS = [['Boucherie Errazi', 15, 3], ['Métro Casablanca', 30, 2], ['Huileries Sefrioui', 30, 1], ['NABC', 7, 2]];
  const unpaid = ([name, , late]) => bought().filter((x) => x.supplier === name).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-late);
  const owed = () => {
    const B = bought(), now = today(), ago = (d) => Math.round((at(now, 12) - Date.parse(d + 'T12:00:00')) / DAY), card = (name) => W.KiwiVenue.getSuppliers(SHOP).find((s) => from(s.name) === from(name)) || {}, slipNo = (x) => 'BL-' + String(1000 + Math.floor(roll(x.id) * 9000));
    return { key: SHOP + B.length + (B[0] || {}).id, make({ sup, l }) {
      const suppliers = [], lines = [], pending = []; TERMS.forEach(([name, days, late], i) => { const id = 'smp-sup-' + i, L = B.filter((x) => x.supplier === name).sort((a, b) => (a.date < b.date ? -1 : 1)); suppliers.push(sup(id, name, card(name).contact || '', '', days)); L.forEach((x, j) => { lines.push(l(id, ago(x.date), 'in', x.amountCents, 'purchase', 'other', slipNo(x))); if (j < L.length - late) lines.push(l(id, Math.max(0, ago(x.date) - 5), 'out', x.amountCents, 'payment', 'transfer', '')); }); });
      const fruit = B.filter((x) => x.supplier === 'Fruits Premium').pop(); if (fruit) { suppliers.push(sup('smp-sup-9', 'Fruits Premium', card('Fruits Premium').contact || '', '', 0)); pending.push(l('smp-sup-9', ago(fruit.date), 'in', fruit.amountCents, 'purchase', 'other', slipNo(fruit), { pending: true, createdBy: (W.KiwiDemoClock.rota(SHOP)[0] || [''])[0].split(' ')[0] })); }
      return { suppliers, lines, pending, unlinked: [], orders: {} };
    } };
  };
  /* the same debts, delivery by delivery, for whoever counts them on their own (Kiwi AI): the page and the assistant say one figure */
  const debts = () => {
    const card = (name) => W.KiwiVenue.getSuppliers(SHOP).find((s) => from(s.name) === from(name)) || {};
    const list = TERMS.map(([name, terms, late], i) => { const D = unpaid([name, terms, late]).map((x) => ({ id: x.id, date: x.date, cents: x.amountCents, total: x.amountCents, kind: 'purchase', ref: 'BL-' + String(1000 + Math.floor(roll(x.id) * 9000)), note: '', vat: () => 0 })); return { id: 'smp-sup-' + i, name, phone: card(name).contact || '', terms, cents: D.reduce((n, x) => n + x.cents, 0), debts: D }; }).filter((x) => x.cents > 0);
    return { list, waiting: bought().some((x) => x.supplier === 'Fruits Premium') ? 1 : 0 };
  };
  /* what comes back every month: named by its family, in the language on screen */
  const RENT = { rent: 55000, utilities: 19500, telecom: 900, insurance: 3200, accounting: 3500, financing: 24000, software: 399, maintenance: 2500, marketing: 4000 };
  function charges() {
    const doc = store().get('charges', SHOP) || {}, from = iso(plus(today(), -400)).slice(0, 7), when = Date.now(); if ((doc.lines || []).some((l) => !mine(l))) return;
    const own = (k, d) => (Object.keys((doc[k] || {}).channels || {}).length ? doc[k] : d); /* a rate changed here stays changed */
    store().set('charges', SHOP, { v: 1, ...doc, packaging: own('packaging', { channels: { takeaway: 1.5, glovo: 3 }, items: {} }), lines: Object.keys(RENT).map((cat) => ({ id: 'smp-' + cat, label: '', cat, freq: 'month', versions: [{ from, amount: RENT[cat] }], until: null, updatedAt: when })), social: { rate: 21.09 }, commissions: own('commissions', { methods: { card: 1.5, wallet: 1 }, channels: { glovo: 25 }, fees: {} }), updatedAt: when });
  }
  function hours() { const H = W.KiwiHours; if (!H || H.isConfigured(SHOP)) return; const w = H.blank(); Object.keys(w.week).forEach((d) => { w.week[d] = { open: true, periods: [{ from: '07:00', to: '01:00' }] }; }); H.set(w, SHOP); }

  /* ── the storeroom: delivered this week, and it uses what the dishes sold have used ── */
  let k = 0, sold = 0; const SHORT = { inv02: .3, inv03: .62 }, /* chicken runs low, not the lamb no dish uses */ few = (v, u) => (/^(kg|l|g)$/i.test(u) ? Math.round(v * 10) / 10 : Math.round(v)), cut = (q, u, unit) => (/^(g|ml)$/.test(u) && /^(kg|l)$/i.test(unit) ? q / 1000 : q);
  /* how many days its supplier leaves between two visits, and the last one */
  const every = (b) => (b ? Math.max(...b[2].map((d, i, L) => (L[(i + 1) % L.length] - d + 7) % 7 || 7)) : 7), came = (b) => { let d = today(); for (let i = 0; b && i < 8; i++, d = plus(d, -1)) if (b[2].includes(d.getDay()) && (i || Date.now() >= shopAt(d, +b[6].slice(0, 2)))) return iso(d); return iso(plus(today(), -4)); };
  function pantry() {
    const V = W.KiwiVenue, L = V.getInventory(SHOP); if (k || !L || !L.length || !W.KiwiHomeChannels) return; const now = Date.now(), U = {}, by = {}; let spent = 0, R = {};
    /* the recipes of the sample (sample-recipes.js), under each name of the dish */
    dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'recipes', take: (x) => { R = x; } } })); W.KiwiDemoClock.card(SHOP).forEach((c) => c.all.forEach((t) => { by[t] = (R[c.all[0]] || [0, []])[1]; }));
    const X = Object.fromEntries(L.map((x) => [x.id, x])); Object.values(by).forEach((r) => r.forEach(([id]) => { U['inv' + id] = 0; }));
    W.KiwiHomeChannels.rows(now - 7 * DAY, now).forEach((t) => { sold += t.amount || 0; t.lines.forEach((l) => { spent += l.cost || 0; (by[l.name] || []).forEach(([id, q, u]) => { const x = X['inv' + id]; if (x) U[x.id] += cut(q, u, x.unit) * (l.qty || 1); }); }); });
    /* what no recipe names (drinks, napkins) is the rest of what the week has cost */
    const price = (x) => +x.costPerUnit || 0, free = L.filter((x) => U[x.id] == null), rest = Math.max(0, spent - L.reduce((q, x) => q + (U[x.id] || 0) * price(x), 0)), c = rest / (free.reduce((q, x) => q + (+x.usageThisWeek || 0) * price(x), 0) || 1), tom = +(X.inv08 || {}).usageThisWeek; k = 1;
    L.forEach((x) => { const b = from(x.supplier), week = U[x.id] == null ? (+x.usageThisWeek || 0) * c : U[x.id], par = +x.parLevel || 1, now = SHORT[x.id] == null ? (+x.currentStock || 0) / par : SHORT[x.id], min = (+x.reorderLevel || 0) / par, goal = week ? week / 7 * (every(b) + 1.5) : par * c;
      x.usageThisWeek = x.theoreticalUsage = few(week, x.unit); x.parLevel = few(goal, x.unit) || 1; x.reorderLevel = few(goal * min, x.unit); x.currentStock = few(goal * now, x.unit); x.lastDelivery = came(b); });
    if (tom > 0) k = X.inv08.usageThisWeek / tom;
    V.getSuppliers().forEach((x) => { const b = from(x.name); if (!b) return; x.avgInvoice = b[3]; x.deliverySchedule = b[7]; /* asked when it is read: on a first visit the purchases are written after the storeroom */ Object.defineProperty(x, 'monthlySpend', { configurable: true, enumerable: true, get: () => Math.round(bought().filter((e) => e.supplier === b[0] && e.date > iso(plus(today(), -30))).reduce((q, e) => q + e.amountCents, 0) / 100) }); });
  }
  /* what a supplier has raised: the change its own card tells, on each article the kitchen uses */
  function dearer() {
    const V = W.KiwiVenue, L = V.getInventory(SHOP) || []; return V.getSuppliers().filter((s) => s.priceChangeLast30d > 5).flatMap((s) => L.filter((x) => x.usageThisWeek > 0 && String(x.supplier || '').startsWith(s.name)).map((x) => ({ itemId: x.id, supplierName: s.name, after: x.costPerUnit, before: x.costPerUnit / (1 + s.priceChangeLast30d / 100), pct: s.priceChangeLast30d })));
  }
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'prices' && here() && shop() === SHOP) e.detail.take(dearer()); });
  /* what the storeroom's page asks for: who comes that day, who came, what is on order, and a sentence whose weights follow */
  const swell = (t, f) => t.replace(/(\d+(?:[.,]\d+)?)(?=\s*(?:kg|bottes|MAD|كغ|درهم))/g, (q) => { const v = +q.replace(',', '.') * f; return /[.,]/.test(q) ? v.toFixed(1).replace('.', q.includes(',') ? ',' : '.') : String(Math.round(v)); });
  /* an order names an article, counts it and says its hour as the pages do: « Vendredi, 9 h », « 30 bunches of fresh coriander » is « Fresh coriander 30 bunches » */
  const wares = (t) => {
    const m = /^(.+?) (\d[\d.,]*) (kg|bottes)$/.exec(t), K = W.KiwiSkyWords || ((x) => x); if (!m) return /^Liste type, 14 articles$/.test(t) ? [t, 'Usual list, 14 items', 'القائمة المعتادة، 14 مادة'][n()] : t;
    const it = (W.KiwiVenue.getInventory(SHOP) || []).find((x) => bare(x.name).startsWith(bare(m[1]))), q = +m[2].replace(',', '.'), u = m[3].replace('bottes', 'botte'), R = W.KiwiRestaurantStock; return `${K(it ? it.name : m[1])} ${R && R.text ? W.KiwiSkyDrawing.plain(R.text(q, u)).replace(/ /g, '\u00a0') : m[2] + ' ' + m[3]}`;
  }, clock1 = (t) => t.replace(/\s(\d\d?)(h|pm|س)$/, (_, h, k) => { const v = k === 'pm' ? +h % 12 + 12 : +h; return (n() === 2 ? '، ' : ', ') + v + (n() ? ':00' : '\u00a0h'); });
  const LENT = {
    day: (dow) => BUYS.filter((b) => b[6] && b[2].includes(dow)).sort((a, b) => (a[6] < b[6] ? -1 : 1)).map((b) => ({ name: b[0], /* « 6 h », « 6:00 » */ time: +b[6].slice(0, 2) + (/^(en|ar)/.test(document.documentElement.lang) ? ':00' : '\u00a0h'), cost: b[3] })),
    past: () => bought().slice(-9).reverse().map((x) => ({ date: x.date, sup: x.supplier, total: x.amountCents / 100 })),
    orders: (L) => L.map((o) => { const b = from(o.sup), x = b ? { ...o, total: b[3], items: swell(o.items, b[3] / o.total) } : o; return { ...x, sup: x.sup.replace(' (récurrente)', ''), /* what comes back every week says so on its own mark */ when: clock1(x.when), items: x.items.split(' · ').map(wares).join(' · ') }; }),
    tell: (t) => swell(t, k || 1), get week() { return sold; },
    due: () => { let q = 0; for (let d = today(), i = 0; i < 7; i++, d = plus(d, 1)) if (i) q += LENT.day(d.getDay()).reduce((s, x) => s + x.cost, 0); return q; }, month: () => bought().filter((x) => x.date.slice(0, 7) === iso(today()).slice(0, 7)).length,
  };

  /* ── the tables: the week that has passed, today, and the ten days to come ──
     Whoever booked is someone who sat down: a booking is one of the tickets of the day (assets/demoClock.js › seat), made
     for the table and the hour of that ticket. So the book, the room and the sales tell one story. */
  const MEALS = [['Déjeuner', 'Lunch', 'الغداء'], ['Dîner', 'Dinner', 'العشاء']], TABLE = ['Table', 'Table', 'طاولة'], SEATS = [['1', 4], ['2', 4], ['3', 2], ['4', 4], ['5', 6], ['6', 4], ['7', 6], ['8', 2], ['9', 8], ['10', 4], ['11', 2], ['12', 4], ['21', 2], ['22', 4], ['23', 4], ['24', 6], ['25', 4], ['26', 4], ['27', 4]], GUESTS = ['Salma Idrissi', 'Yassine Benjelloun', 'Claire Moreau', 'Omar Tazi', 'Imane Chraibi', 'James Carter', 'Nadia El Fassi', 'Hicham Berrada', 'Laila Bennis', 'Sofia Rossi', 'Anas Kabbaj', 'Reda Lahlou', 'Kenza Mernissi', 'Marta Gómez', 'Othmane Guessous', 'Zineb Ouali'];
  const QUART = 15 * 6e4, wall = (t) => { const H = W.KiwiHours, d = new Date(H && H.wall ? +H.wall(t) : t); return d.getHours() + d.getMinutes() / 60; };
  const booked = (day) => W.KiwiDemoClock.ledger(day, SHOP).map((r, i) => ({ r, i, luck: roll(day + 'b' + i), h: r.table && r.table[0] !== 'B' && r.guests > 1 ? wall(r.seatedAt) : 0 })).filter((x) => ((x.h >= 12.1 && x.h < 14.2) || (x.h >= 19.2 && x.h < 22.2)) && x.luck < (x.r.guests > 3 ? .3 : .09));
  const state = (r, when) => (r.ts <= when ? 'completed' : r.seatedAt <= when ? 'checked_in' : 'confirmed');
  function tables() {
    const now = today(), B = [], doc = store().get('reservations', SHOP) || {}, when = Date.now(); let g = 0;
    for (let k = -7; k <= 10; k++) { const day = iso(plus(now, k)); booked(day).forEach(({ r, i, luck, h }) => {
      const who = GUESTS[(g += 1 + Math.floor(luck * 9)) % GUESTS.length], meal = h < 17 ? 0 : 1, start = Math.floor(r.seatedAt / QUART) * QUART, s = state(r, when), /* nobody has touched a booking later than now */ asked = when - (1 + Math.floor(luck * 40)) * 36e5, wait = s === 'confirmed' && k === 0 && roll(day + 'w' + i) < .3; if (k > 3 && luck > .16) return;
      B.push({ id: `smp-${day}-${i}`, code: '', customer: { name: who, phone: '', email: '' }, serviceId: 'smp-meal-' + meal, resourceId: wait ? '' : 'smp-table-' + r.table, startAt: start, endAt: start + (meal ? 120 : 90) * 6e4, partySize: r.guests, status: k > 0 && roll(day + 'q' + i) < .14 ? 'requested' : s, source: roll(day + 's' + i) < .5 ? 'public' : 'staff', note: '', createdAt: Math.min(start - (1 + Math.floor(luck * 12)) * DAY, asked), updatedAt: Math.min(start - DAY, asked) }); }); }
    store().set('reservations', SHOP, { ...doc, settings: /* rules nobody has written yet are not a choice */ (doc.settings || {}).updatedAt ? doc.settings : { published: true, confirmation: 'instant', updatedAt: 1 }, services: [...theirs(doc.services), ...MEALS.map((m, i) => ({ id: 'smp-meal-' + i, name: m[n()], duration: i ? 120 : 90, price: 0, deposit: 0, capacity: 1, resourceIds: SEATS.map(([t]) => 'smp-table-' + t), active: true, updatedAt: 1 }))], resources: [...theirs(doc.resources), ...SEATS.map(([t, s]) => ({ id: 'smp-table-' + t, name: `${TABLE[n()]} ${t}`, kind: 'table', capacity: s, active: true, week: null, updatedAt: 1 }))], bookings: [...theirs(doc.bookings), ...B] });
  }
  /* As the hours pass, the guests arrive, then leave: only what nobody has changed by hand moves on. */
  function arrive() {
    if (!here() || shop() !== SHOP || document.hidden) return; const doc = store().get('reservations', SHOP), day = iso(today()), when = Date.now(); if (!doc || !doc.bookings) return; let moved = false; const L = W.KiwiDemoClock.ledger(day, SHOP);
    const list = doc.bookings.map((b) => { const r = b.id.startsWith(`smp-${day}-`) && L[+b.id.split('-').pop()], s = r && ['confirmed', 'checked_in'].includes(b.status) ? state(r, when) : b.status; if (s === b.status || s === 'confirmed') return b; moved = true; return { ...b, status: s, resourceId: b.resourceId || 'smp-table-' + r.table, updatedAt: when }; }); if (moved) store().set('reservations', SHOP, { ...doc, bookings: list });
  }
  /* The meals and the tables follow the language on screen, unless someone has renamed them. */
  function follow() {
    if (!here() || shop() !== SHOP) return; const doc = store().get('reservations', SHOP); if (!doc || !doc.services) return; let moved = false; const turn = (x, all) => { if (all.includes(x.name) && x.name !== all[n()]) { x.name = all[n()]; moved = true; } };
    doc.services.forEach((x) => { const m = MEALS.find((w) => w.includes(x.name)); if (m) turn(x, m); }); doc.resources.forEach((x) => { const k = /\d+$/.exec(x.name); if (k) turn(x, TABLE.map((w) => `${w} ${k[0]}`)); }); if (moved) store().set('reservations', SHOP, doc);
  }

  const go = () => {
    if (!here()) return; if (W.KiwiTeam && W.KiwiTeam.ready) W.KiwiTeam.ready(); if (shop() !== SHOP) return; pantry(); const day = iso(today()); let last = ''; try { last = localStorage.getItem(KEY); } catch (_) { return; }
    if (last !== day) { try { localStorage.setItem(KEY, day); } catch (_) { return; } [hours, expenses, charges, tables].forEach((f) => { try { f(); } catch (_) { /* that page stays as it is */ } }); } arrive(); follow();
  };
  /* What Rapports needs to say where the money of the sales went: the stock at its purchase price, as the Stock page counts
     it, and the customers' cheques still to be cashed. */
  let shelf = null; const books = () => { const I = window.KiwiStockInternal; if (!shelf && I) I.install('sampleShelf', (x) => { shelf = x; return {}; }); pantry(); const L = shelf ? shelf.getInv() : [], due = cheques().filter((x) => x.direction === 'received' && ['received', 'deposited'].includes(x.status)).reduce((n, x) => n + x.amountCents, 0); return { stock: { cents: L.length ? Math.round(shelf.totalValue(L) * 100) : 0, units: 0, unpriced: 0 }, owed: { cents: due, inCash: due, cheques: due, platforms: 0 } }; };
  /* what is short in the storeroom, and what brings it back to its level: the lines its own page says to deal with first */
  const NEED = [['En rupture', '1 jour de stock', '{n} jours de stock'], ['Out of stock', '1 day left', '{n} days left'], ['نفد من المخزون', 'يكفي ليوم واحد', 'يكفي لعدد أيام: {n}']];
  /* the stock page's own parts may still be on their way: asked again a moment later */
  let later = 0; const need = () => { const O = W.KiwiStockOperatingDay; if (!O) return null; pantry(); let R; try { R = O.overviewAlerts(O.catalogue()); } catch (_) { clearTimeout(later); later = setTimeout(() => dispatchEvent(new Event('kiwi:due')), 700); return null; } const A = R.alerts.filter((x) => x.parLevel > (+x.currentStock || 0)).slice(0, 5); if (!A.length) return null; const say = (v) => W.KiwiSkyDrawing.plain((Math.round(v * 10) / 10).toLocaleString(['fr-FR', 'en-GB', 'ar-MA-u-nu-latn'][n()])), mad = ['MAD', 'MAD', 'درهم'][n()]; let sum = 0;
    const L = A.map((x) => { const now = +x.currentStock || 0, B = O.buy(x), q = B && B.want > 0 ? B.want * B.factor : x.parLevel - now, cost = q * (+x.costPerUnit || 0), d = x.usageThisWeek > 0 ? Math.round(now / (x.usageThisWeek / 7)) : null, T = NEED[n()]; sum += cost; return { n: x.name, s: [now ? d == null ? '' : d < 2 ? T[1] : T[2].replace('{n}', d) : T[0], String(x.supplier || '').split(' · ')[0]].filter(Boolean).join(', '), q: W.KiwiSkyDrawing.plain(W.KiwiRestaurantStock.text(Math.round(q * 10) / 10, x.unit)), p: say(Math.round(cost)) + ' ' + mad, hot: !now }; });
    return { L, tot: say(Math.round(sum)) + ' ' + mad }; };
  /* The till of a day: opened with a float, its cash purchases taken out, counted at night. A few dirhams are missing now and then, as in life; today is still open. */
  const GAP = [0, 0, -10, 0, 5, 0, 0, -20, 0, 0, 10, 0, 0];
  const till = (d) => {
    const R = W.KiwiDayReport, S = W.KiwiDemoClock.getDaySales(d), crew = W.KiwiDemoClock.rota(SHOP); if (!S.length || !crew.length) return null; const k = Math.round(Date.parse(d) / 864e5), sum = (m) => S.reduce((n, s) => n + (s.method === m ? s.amount : 0), 0), late = crew.filter((r) => r[2] === 24);
    const out = ((store().get('expenses', SHOP) || {}).list || []).filter((x) => mine(x) && x.date === d && x.method === 'cash').map((x) => ({ type: 'out', amount: x.amountCents / 100, reason: x.supplier || x.note || '', ts: x.createdAt })), o = { openedAt: S[0].ts - 11 * 6e4, openedBy: crew[0][0], openingFloat: 1000, cashMovements: out };
    return d === R.today() ? o : { ...o, closedAt: S[S.length - 1].ts + 14 * 6e4, closedBy: late[k % late.length][0], terminalCardTotal: sum('card'), countedCash: 1000 + sum('cash') - out.reduce((n, m) => n + m.amount, 0) + GAP[k % GAP.length] };
  };
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'day' && here() && shop() === SHOP) e.detail.take(till(e.detail.day)); });
  /* What to prepare tomorrow: what the tickets of the last eight same weekdays sold of each dish, the usual count and the span between a quiet one and a busy one. Same shape as the saved forecast of a real shop (functions/api/forecast.js): the home and Kiwi AI read the same list. */
  let soon = null; const ahead = () => {
    const d = plus(today(), 1), key = iso(d); if (soon && soon.day === key && soon.of === shop()) return soon; const by = new Map(), C = W.KiwiDemoClock, N = 8; if (!C) return null;
    for (let k = 1; k <= N; k++) for (const s of C.getDaySales(iso(plus(d, -7 * k)))) for (const l of s.amount > 0 ? s.lines || [] : []) { const x = by.get(l.name) || by.set(l.name, Array(N).fill(0)).get(l.name); x[k - 1] += +l.qty || 1; }
    const items = [...by].map(([name, L]) => { const S = [...L].sort((a, b) => a - b); return { name, qty: Math.round(L.reduce((a, b) => a + b, 0) / N), lo: S[1], hi: S[N - 2] }; }).filter((x) => x.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 10); return items.length < 3 ? null : (soon = { ready: true, of: shop(), day: key, to: key, items });
  };
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'forecast' && here()) e.detail.take(ahead()); });
  /* who sells, on the planning and on the tickets alike */
  const crew = () => { const T = W.KiwiTeam, C = W.KiwiDemoClock, on = new Set((C && C.rota ? C.rota(SHOP) : []).map((r) => r[0])), L = (T && T.roster ? T.roster() : []).filter((m) => on.has(m.name)); return L.length ? L.map((m) => ({ name: m.name, role: m.role, i: m.name.split(' ').map((q) => q[0]).join('').slice(0, 2) })) : null; };
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'crew' && here() && shop() === SHOP) e.detail.take(crew()); if (e.detail.page === 'need' && here() && shop() === SHOP) e.detail.take(need()); if (e.detail.page === 'team') e.detail.take(team); if (e.detail.page === 'staff' && here()) e.detail.take(staff()); if (e.detail.page === 'cheques' && here() && shop() === SHOP) e.detail.take(cheques()); if (e.detail.page === 'purse' && here() && shop() === SHOP) e.detail.take(books()); if (e.detail.page === 'owed' && here() && shop() === SHOP) e.detail.take(owed()); if (e.detail.page === 'debts' && here() && shop() === SHOP) e.detail.take(debts()); if (e.detail.page === 'stock' && here() && shop() === SHOP) { pantry(); e.detail.take(LENT); } });
  if (root.hasAttribute('data-kiwi-later')) document.addEventListener('kiwi:dashboard-owners-ready', go, { once: true }); else go();
  addEventListener('kiwi:venuechange', () => setTimeout(go)); setInterval(arrive, 30000); addEventListener('kiwi:langchange', () => setTimeout(follow));
})();
