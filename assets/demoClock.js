/* Kiwi demo ledger: deterministic business-day sales shared by Home, Orders
 * and Reports. No writes, no merchant data, and no future timestamps.
 * The legacy clock shape remains for chart consumers; totals are sums of sales.
 */
(() => {
  'use strict';

  const TICK_MS = 3000;
  const HOURS = ['11h','12h','13h','14h','15h','16h','17h','18h','19h','20h','21h','22h','23h','00h','01h','02h'];
  const N = HOURS.length;      // 16

  /* ═══════════════ DAILY TARGETS PER VENUE ═══════════════ */

  const TARGETS = {
    cafeAtlas:    { revenue: 31500, tx: 215, tips: 2400, panierAvg: 146, ratioCard: 68, regularsRatio: 0.26, successRate: 99.34 },
    maisonMansour:{ revenue: 14000, tx: 48,  tips: 0,    panierAvg: 292, ratioCard: 85, regularsRatio: 0.23, successRate: 99.6 },
    spaBahia:     { revenue: 10500, tx: 22,  tips: 1500, panierAvg: 477, ratioCard: 92, regularsRatio: 0.65, successRate: 92.5 },
  };

  /* ═══════════════ HOUR-BY-HOUR WEIGHTS — each row sums to ~1.0 ═══════════════ */

  const HOUR_WEIGHTS = {
    cafeAtlas: {
      // Restaurant rhythm: lunch peak 12-14h, dinner peak 19-22h, late-night tail.
      rev:  [0.018, 0.075, 0.110, 0.090, 0.040, 0.028, 0.040, 0.062, 0.100, 0.135, 0.130, 0.090, 0.052, 0.018, 0.008, 0.004],
      tx:   [0.020, 0.085, 0.130, 0.105, 0.040, 0.025, 0.035, 0.055, 0.095, 0.120, 0.110, 0.080, 0.050, 0.025, 0.018, 0.007],
      tips: [0.012, 0.065, 0.115, 0.100, 0.030, 0.020, 0.030, 0.060, 0.110, 0.150, 0.140, 0.090, 0.050, 0.020, 0.005, 0.003],
    },
    maisonMansour: {
      // Boutique rhythm: morning tourists 11-13h, evening shoppers 17-20h, closes 20h.
      rev:  [0.080, 0.130, 0.105, 0.050, 0.038, 0.052, 0.110, 0.135, 0.150, 0.130, 0.018, 0.002, 0.000, 0.000, 0.000, 0.000],
      tx:   [0.082, 0.135, 0.108, 0.050, 0.040, 0.054, 0.108, 0.130, 0.145, 0.125, 0.015, 0.005, 0.003, 0.000, 0.000, 0.000],
      tips: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    },
    spaBahia: {
      // Spa rhythm: morning + afternoon appointments, closes ~22h.
      rev:  [0.050, 0.115, 0.140, 0.085, 0.105, 0.140, 0.115, 0.085, 0.055, 0.035, 0.020, 0.005, 0.000, 0.000, 0.000, 0.000],
      tx:   [0.045, 0.110, 0.135, 0.085, 0.100, 0.140, 0.115, 0.090, 0.060, 0.045, 0.045, 0.018, 0.007, 0.005, 0.000, 0.000],
      tips: [0.040, 0.110, 0.140, 0.090, 0.110, 0.150, 0.110, 0.080, 0.060, 0.045, 0.035, 0.020, 0.008, 0.002, 0.000, 0.000],
    },
  };

  /* ═══════════════ STATE ═══════════════ */

  const subscribers = new Set();
  let lastFraction = 0;
  let started = false;

  // One deterministic, read-only rehearsal ledger. Never persisted or uploaded.
  // Use the report engine's merchant-time 05:00 business boundary everywhere.
  const ledgerCache = new Map();
  function dayContext(day) {
    const dr = window.KiwiDayReport;
    if (!dr) return null;
    const key = day || dr.today();
    return { day: key, ...dr.dayBounds(key) };
  }
  function demoVenue() {
    if (!simulationAllowed()) return null;
    const venue = window.KiwiVenue?.getVenue?.() || 'cafeAtlas';
    return TARGETS[venue] ? venue : null;
  }
  /* La carte de la démo : ce qui se vend, à quel prix, dans la langue de l'écran.
     Un ticket est fait de ces articles, donc son total est leur somme, et les
     ventes du jour, les plats les plus vendus, l'équipe et les canaux sont tous
     lus sur les mêmes tickets (29 déc. 2026). [fr, en, ar, prix, photo, poids]. */
  const CARD = {
    cafeAtlas: {
      plat: [['Tajine kefta œuf', 'Kefta and egg tagine', 'طاجين كفتة بالبيض', 85, 'dishes/tajine-kefta', 34], ['Tajine poulet citron', 'Lemon chicken tagine', 'طاجين دجاج بالحامض', 95, 'dishes/tajine-poulet', 17],
        ['Couscous végétarien', 'Vegetable couscous', 'كسكس بالخضر', 65, 'dishes/couscous-legumes', 15], ['Brochettes de poulet', 'Chicken skewers', 'أسياخ دجاج', 78, 'dishes/brochettes-poulet', 14], ['Pastilla aux fruits de mer', 'Seafood pastilla', 'بسطيلة بفواكه البحر', 130, 'dishes/pastilla-seafood', 0], ['Pastilla au poulet', 'Chicken pastilla', 'بسطيلة بالدجاج', 90, 'dishes/pastilla-poulet', 10]],
      entree: [['Salade marocaine', 'Moroccan salad', 'سلطة مغربية', 32, 'dishes/salade-marocaine', 6], ['Zaalouk', 'Aubergine zaalouk', 'زعلوك', 28, 'dishes/zaalouk', 0], ['Harira', 'Harira soup', 'حريرة', 22, 'dishes/harira', 5]],
      doux: [['Msemen beurre & miel', 'Msemen with butter and honey', 'مسمن بالزبدة والعسل', 12, 'dishes/msemen', 7], ['Baghrir', 'Baghrir pancakes', 'بغرير', 15, 'dishes/baghrir', 4], ['Crème brûlée', 'Crème brûlée', 'كريم بروليه', 38, 'dishes/creme-brulee', 3]],
      boisson: [['Thé à la menthe', 'Mint tea', 'أتاي بالنعناع', 12, 'dishes/mint-tea', 9], ['Orange pressée', 'Fresh orange juice', 'عصير برتقال', 18, 'dishes/orange-juice', 5], ['Café noir', 'Black coffee', 'قهوة سوداء', 14, 'dishes/espresso', 5]],
    },
    maisonMansour: { tout: [['Foulard en soie', 'Silk scarf', 'وشاح حرير', 180, 'retail-photos/foulard', 26], ['Huile d’argan', 'Argan oil', 'زيت أركان', 120, 'retail-photos/argan', 24], ['Coussin tissé', 'Woven cushion', 'وسادة منسوجة', 240, 'retail-photos/coussin', 20],
      ['Babouches en cuir', 'Leather babouches', 'بلغة جلدية', 450, 'retail-photos/babouche', 12], ['Théière argentée', 'Silver teapot', 'براد فضي', 680, 'retail-photos/theiere', 4], ['Lampe artisanale', 'Handmade lamp', 'مصباح تقليدي', 920, 'retail-photos/lampe', 2], ['Caftan brodé', 'Embroidered caftan', 'قفطان مطرز', 1890, 'retail-photos/caftan', 1]] },
    spaBahia: { tout: [['Hammam traditionnel', 'Traditional hammam', 'حمام تقليدي', 350, '', 30], ['Gommage corps', 'Body scrub', 'تقشير الجسم', 400, '', 18], ['Massage relaxant 60 min', 'Relaxing massage, 60 min', 'تدليك استرخاء 60 دقيقة', 550, '', 18], ['Soin du visage', 'Facial', 'عناية بالوجه', 650, '', 10], ['Modelage pieds', 'Foot massage', 'تدليك القدمين', 280, '', 14], ['Forfait Argan', 'Argan package', 'باقة أركان', 850, '', 5]] },
  };
  const KIND = { plat: ['Plats', 'Mains', 'الأطباق'], entree: ['Entrées', 'Starters', 'المقبلات'], doux: ['Douceurs', 'Sweets', 'الحلويات'], boisson: ['Boissons', 'Drinks', 'المشروبات'], maisonMansour: ['Artisanat', 'Crafts', 'الصناعة التقليدية'], spaBahia: ['Soins', 'Treatments', 'العلاجات'] };
  Object.keys(CARD).forEach((v) => Object.keys(CARD[v]).forEach((k) => CARD[v][k].forEach((x) => { x[6] = KIND[k] || KIND[v]; })));
  /* Ce que coûte chaque article, en dirhams HT : les rapports en tirent la marge. */
  const COST = { 'Tajine kefta œuf': 26, 'Tajine poulet citron': 33, 'Couscous végétarien': 15, 'Brochettes de poulet': 27, 'Pastilla au poulet': 34, 'Pastilla aux fruits de mer': 54, 'Zaalouk': 5, 'Salade marocaine': 7, 'Harira': 5, 'Msemen beurre & miel': 2.5, 'Baghrir': 3, 'Crème brûlée': 9, 'Thé à la menthe': 1.5, 'Orange pressée': 6, 'Café noir': 2.5, 'Foulard en soie': 64, 'Huile d’argan': 52, 'Coussin tissé': 104, 'Babouches en cuir': 170, 'Théière argentée': 330, 'Lampe artisanale': 390, 'Caftan brodé': 760, 'Hammam traditionnel': 45, 'Gommage corps': 70, 'Massage relaxant 60 min': 95, 'Soin du visage': 140, 'Modelage pieds': 38, 'Forfait Argan': 190 };
  const CREW = { maisonMansour: [['Karima Idrissi', 48], ['Aicha Benali', 30], ['Rania Tazi', 22]], spaBahia: [['Nour El Hassan', 44], ['Salma Benkirane', 34], ['Yasmine Bouchikhi', 22]] };
  /* Qui est en salle au café, et de quelle heure à quelle heure : les tickets, le planning, le plan de salle et
     l'accueil lisent la même équipe. Personne n'encaisse un jour où le planning le dit absent. */
  const ROTA = [['Fatima Khalki', 7, 14], ['Lina Saidi', 10, 17], ['Hamid Jelloul', 17, 24], ['Youssef Amrani', 17, 24], ['Sofia Belkadi', 17, 24]];
  function serving(area, hour) { const h = hour < 5 ? hour + 24 : hour, on = ROTA.filter((r) => h >= r[1] && h < r[2]), L = on.length ? on : ROTA.slice(2); return L[area % L.length][0]; }
  const areaOf = (t) => (t[0] === 'B' ? 3 : t > 20 ? 2 : t > 6 ? 1 : 0);
  /* L'heure des ventes, de 7 h à minuit : midi et le soir au restaurant. */
  const FLOW = { cafeAtlas: [2, 5, 5, 4, 5, 10, 12, 8, 4, 4, 5, 5, 8, 11, 8, 4, 2, 1], maisonMansour: [0, 0, 2, 6, 10, 9, 5, 5, 7, 10, 13, 13, 10, 6, 3, 1, 0, 0], spaBahia: [0, 1, 4, 10, 12, 9, 6, 9, 13, 12, 9, 7, 5, 3, 1, 0, 0, 0] };
  const WAYS = { cafeAtlas: [['dining', 50], ['takeaway', 19], ['glovo', 14], ['orderpro', 17]], maisonMansour: [['counter', 72], ['delivery', 16], ['cheque', 12]], spaBahia: [['cabin', 87], ['home', 13]] };
  const REGULARS = ['Karim B.', 'Sara L.', 'Youssef A.', 'Nawal K.', 'Hassan J.', 'Imane M.', 'Mehdi R.', 'Lina S.', 'Yasmine H.', 'Omar F.', 'Fatima Z.', 'Rachid O.', 'Ahmed T.', 'Kenza M.', 'Anas B.', 'Salma D.', 'Othmane G.', 'Rim J.', 'Ilyas N.', 'Douae B.', 'Hiba M.', 'Reda H.', 'Zineb O.', 'Adam S.', 'Meryem Z.', 'Amine C.'];
  const LANGS = { fr: 0, en: 1, ar: 2 };
  function demoLang() {
    let l = 'fr';
    try { l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) {}
    return l in LANGS ? l : 'fr';
  }
  /* Le même jour donne toujours les mêmes tickets. */
  function dice(seed) { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }
  function draw(list, at, roll) { let q = roll * list.reduce((n, x) => n + x[at], 0); for (const x of list) { q -= x[at]; if (q < 0) return x; } return list[list.length - 1]; }
  function basket(venue, hour, away, roll) {
    const card = CARD[venue], put = new Map(), add = (x) => put.set(x, (put.get(x) || 0) + 1);
    if (card.tout) { add(draw(card.tout, 5, roll())); if (roll() < .22) add(draw(card.tout, 5, roll())); return [...put]; }
    const meal = (hour >= 11 && hour < 15) || (hour >= 19 && hour < 23), covers = 1 + Math.floor(roll() * (away ? 1.7 : meal ? 2.7 : 2.2));
    for (let c = 0; c < covers; c++) {
      if (meal) { add(draw(card.plat, 5, roll())); if (roll() < .3) add(draw(card.entree, 5, roll())); if (roll() < .18) add(draw(card.doux, 5, roll())); } else { add(draw(card.doux, 5, roll())); if (roll() < .3) add(draw(card.plat, 5, roll())); }
      if (roll() < .85) add(draw(card.boisson, 5, roll()));
    }
    return [...put];
  }
  /* Les tables du café et leurs places. Un ticket servi à table s'y est assis avant de payer : la plus petite table
     libre qui convient, le temps d'un café ou celui d'un repas. Le plan de salle et les réservations lisent les mêmes. */
  const TABLES = [['1', 4], ['2', 4], ['3', 2], ['4', 4], ['5', 6], ['6', 4], ['7', 6], ['8', 2], ['9', 8], ['10', 4], ['11', 2], ['12', 4], ['21', 2], ['22', 4], ['23', 4], ['24', 6], ['25', 4], ['26', 4], ['27', 4], ['B1', 1], ['B2', 1], ['B3', 1], ['B4', 2], ['B5', 2]];
  function seat(row, free, pick, hour) {
    const eat = row.lines.reduce((n, l) => n + (l.cat !== KIND.boisson[LANGS[demoLang()]] ? l.qty : 0), 0), guests = Math.max(1, Math.min(8, eat)), meal = row.lines.some((l) => l.cat === KIND.plat[LANGS[demoLang()]]);
    const stay = (meal ? 38 + guests * 4 : 20) * 6e4 + Math.floor(pick * (meal ? 26 : 24)) * 6e4, from = row.ts - stay, fit = TABLES.filter((t) => t[1] >= guests).sort((a, b) => a[1] - b[1]);
    const open = fit.filter((t) => (free.get(t[0]) || 0) <= from), near = open.length ? open.filter((t) => t[1] <= open[0][1] + 2) : [fit.reduce((a, b) => ((free.get(b[0]) || 0) < (free.get(a[0]) || 0) ? b : a))], t = near[Math.floor(pick * near.length)];
    row.table = t[0]; row.guests = guests; row.seatedAt = Math.min(row.ts - 12 * 6e4, Math.max(from, free.get(t[0]) || 0)); free.set(t[0], row.ts + 5 * 6e4);
    row.staff = serving(areaOf(t[0]), hour); /* celui qui sert ces tables à cette heure */
  }
  /* `shop` : un autre commerce de la démo (les rapports les mettent côte à côte) ; sans lui, celui de l'écran. */
  function ledger(day, shop) {
    const venue = shop ? (simulationAllowed() && TARGETS[shop] ? shop : null) : demoVenue(), context = dayContext(day);
    if (!venue || !context) return [];
    const { from, to } = context, target = TARGETS[venue];
    /* La langue entre dans la clé : les articles sont nommés dans la langue de
       l'écran, et changer de langue doit relire le grand livre. */
    const key = venue + ':' + context.day + ':' + from + ':' + to + ':' + demoLang();
    if (!ledgerCache.has(key)) {
      /* Chaque jour a son propre nombre de tickets (environ ±6 %) et ses propres
         tickets : « vs hier » se lit comme une vraie semaine. */
      const roll = dice(Array.from(context.day + venue).reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)), at = LANGS[demoLang()];
      const count = Math.max(1, Math.round(target.tx * (1 + (roll() - 0.5) * 0.12))), flow = FLOW[venue], all = flow.reduce((n, x) => n + x, 0), rows = [], free = new Map();
      for (let i = 0; i < count; i++) {
        // Service hours 07:00 to 01:00, never at 4 am.
        let q = (i + 0.5) / count * all, h = 0;
        while (h < flow.length - 1 && q >= flow[h]) q -= flow[h++];
        const ts = from + Math.floor((2 + h + q / flow[h]) * 3600000), hour = (7 + h) % 24, way = draw(WAYS[venue], 1, roll())[0], seated = way === 'dining' || way === 'orderpro';
        const lines = basket(venue, hour, !seated, roll).map(([x, qty]) => ({ name: x[at], qty, total: x[3] * qty, price: x[3], cat: x[6][at], photo: x[4], taxRate: venue === 'cafeAtlas' ? 10 : 20, cost: COST[x[0]] * qty }));
        const method = way === 'cheque' ? 'cheque' : i % 4 === 0 ? 'cash' : i % 4 === 1 ? 'wallet' : 'card', known = roll() < target.regularsRatio;
        rows.push({ id: 'DEMO-' + context.day + '-' + (i + 1), ref: 'D-' + (i + 1), ts, amount: lines.reduce((n, l) => n + l.total, 0), method, tip: 0, channel: way,
          table: null, pick: venue === 'cafeAtlas' && seated ? roll() : null, staff: CREW[venue] ? draw(CREW[venue], 1, roll())[0] : serving(Math.floor(roll() * 4), hour), known,
          customer: known ? REGULARS[Math.floor(roll() * REGULARS.length)] : 'Client ' + (i % 25 + 1), lines });
        const row = rows[i], pick = row.pick; delete row.pick; if (pick != null) seat(row, free, pick, hour);
      }
      ledgerCache.set(key, rows);
      if (ledgerCache.size > 420) ledgerCache.delete(ledgerCache.keys().next().value);
    }
    return ledgerCache.get(key);
  }
  /* Les mêmes tickets pour qui ne fait que les additionner : rien n'est recopié, rien ne doit y être changé.
     Trente jours, c'est 6 500 tickets ; les recopier pour chaque chiffre de l'accueil coûtait des images. */
  function peek(day) {
    const rows = ledger(day), now = Date.now();
    return !rows.length || rows[rows.length - 1].ts <= now ? rows : rows.filter(row => row.ts <= now);
  }
  function getDaySales(day) {
    return ledger(day).filter(row => row.ts <= Date.now()).map(row => ({...row, lines: row.lines.map(line => ({...line}))}));
  }
  function getSales(days = 30) {
    const context = dayContext();
    if (!demoVenue() || !context) return [];
    let rows = [];
    for (let i = 0; i < Math.min(30, Math.max(1, days)); i++) {
      const day = new Date(Date.parse(context.day + 'T12:00:00Z') - i * 86400000).toISOString().slice(0,10);
      rows = rows.concat(getDaySales(day));
    }
    return rows;
  }
  /* Les tickets d'exemple entre deux instants, quelle que soit la période (l'export Excel des ventes). */
  function between(from, to) {
    const rows = [];
    for (let t = from - (((from - 5 * 36e5) % 864e5) + 864e5) % 864e5, n = 0; t < to && n < 400; t += 864e5, n++) rows.push(...getDaySales(new Date(t - 5 * 36e5).toISOString().slice(0, 10)).filter((r) => r.ts >= from && r.ts < to));
    return rows;
  }
  function getRealFraction() {
    const context = dayContext();
    return context ? Math.max(0, Math.min(1, (Date.now() - context.from) / (context.to - context.from))) : 0;
  }

  /* Cumulative weight at sim position (0..N), linear-interpolated within an hour. */
  function cumulativeAt(weights, fraction) {
    if (!weights || !weights.length) return 0;
    const pos = fraction * N;
    const idx = Math.min(N - 1, Math.floor(pos));
    const within = Math.min(1, Math.max(0, pos - idx));
    let cum = 0;
    for (let i = 0; i < idx; i++) cum += weights[i];
    cum += (weights[idx] || 0) * within;
    return cum;
  }

  /* ═══════════════ PUBLIC: SIM STATE SNAPSHOT ═══════════════ */

  /* ═══════════════ PROVENANCE GATE ═══════════════
   * This file is a SIMULATOR. It replays one day of Café Atlas — an hour-weight
   * curve times a daily target — so the demo has a business that breathes.
   *
   * getSimState() used to answer for any venue at all: an id it had never heard
   * of fell through to `TARGETS.cafeAtlas`, and it never once asked whether the
   * session was real. So a signed-in merchant's dashboard asked "what has today
   * taken?" and was handed Café Atlas's rehearsal — 31 500 MAD of revenue and
   * 215 transactions that belong to nobody. The number did not stay put either:
   * it reached the hero insight ("votre creux de 15h–17h ne pèse que…"), and it
   * reached the assistant's system prompt under the heading "activité en direct,
   * ce que la caisse a enregistré depuis l'ouverture aujourd'hui" — presented to
   * the model, and through it to the merchant, as their own till.
   *
   * One gate, at the source, so every consumer inherits it. They all read
   * through `?.` or `isActive()` and degrade to showing nothing, which is the
   * right thing to show when there is nothing to show. */
  function simulationAllowed() {
    try {
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return false;
      if (window.KiwiVenue && window.KiwiVenue.isCustom && window.KiwiVenue.isCustom()) return false;
    } catch (_) { return false; }
    return true;
  }

  function getSimState() {
    if (!simulationAllowed()) return null;
    const f = getRealFraction();
    const venue = window.KiwiVenue?.getVenue?.() || 'cafeAtlas';
    /* An unknown venue is NOT Café Atlas. Falling back to its curve is how a
     * merchant ended up reading someone else's day; return nothing instead. */
    if (!TARGETS[venue] || !HOUR_WEIGHTS[venue]) return null;
    const target = TARGETS[venue];
    const weights = HOUR_WEIGHTS[venue];

    const pos = f * N;
    const simIdx = Math.min(N - 1, Math.floor(pos));
    const simWithin = Math.min(1, Math.max(0, pos - simIdx));
    const simHourLabel = HOURS[simIdx] || '11h';
    const simMinute = Math.floor(simWithin * 60);

    const wRev  = cumulativeAt(weights.rev,  f);
    const wTx   = cumulativeAt(weights.tx,   f);
    const wTips = cumulativeAt(weights.tips, f);

    const sales = getDaySales();
    const cumRevenue = sales.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
    const cumTx = sales.length;
    const cumTips = sales.reduce((sum, row) => sum + row.tip, 0);

    // Derived KPIs
    const panierMoyen = cumTx > 0 ? Math.round(cumRevenue / cumTx) : 0;
    const cumRegulars = Math.round(cumTx * target.regularsRatio);

    return {
      fraction: f,
      simIdx, simWithin, simHourLabel, simMinute,
      cumRevenue, cumTx, cumTips, cumRegulars,
      panierMoyen,
      target, weights,
      venue,
    };
  }

  /* ═══════════════ TICK LOOP ═══════════════ */

  function tick() {
    const state = getSimState();
    /* The gate can close mid-session — identity.js populates window.KiwiMe
     * after login, and the venue switcher can move to a custom venue. Stop
     * fanning out simulated state the moment it does. */
    if (!state) { started = false; window.__kiwiDemoActive = false; return; }
    const isReset = state.fraction < lastFraction - 0.05;  // wrapped past :59
    lastFraction = state.fraction;
    subscribers.forEach(fn => { try { fn(state, isReset); } catch (_) {} });
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  function start() {
    if (started) return;
    if (!/dashboard(?:\.html)?(?:$|\/)/.test(location.pathname)) return;
    /* Never start on a real session. kiwi-env.js is loaded before this file,
     * so the hostname half of the answer is already known here; the signed-in
     * half arrives later and tick() re-checks every 3 s. */
    if (!simulationAllowed()) return;
    started = true;
    window.__kiwiDemoActive = true;

    // First tick on next frame so subscribers attach first
    requestAnimationFrame(() => {
      lastFraction = getRealFraction();
      tick();
      /* Someone has just pressed something and it is moving: the sample waits for the next beat
       * (on a phone this one costs four frames, in the middle of the bars or of a window opening). */
      let pressed = -1e4;
      ['pointerdown', 'click', 'keydown'].forEach((t) => window.addEventListener(t, () => { pressed = performance.now(); }, { capture: true, passive: true }));
      setInterval(() => { if (performance.now() - pressed > 1500) tick(); }, TICK_MS);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.KiwiDemoClock = {
    getSimState,
    getDaySales, getSales, peek, between, ledger, ways: (shop) => (WAYS[shop] || []).map((x) => x[0]),
    rota: (shop) => (shop === 'cafeAtlas' ? ROTA : []), serving: (table, hour) => serving(areaOf(String(table)), hour),
    /* la carte d'un commerce de la démo, vendue ou non */
    card: (shop) => (CARD[shop] && simulationAllowed() ? Object.values(CARD[shop]).flat().map((x) => ({ name: x[LANGS[demoLang()]], category: x[6][LANGS[demoLang()]], all: x.slice(0, 3), under: x[6], price: x[3], cost: COST[x[0]] || 0, photo: x[4] ? 'assets/' + x[4] + '.webp' : '' })) : []),
    subscribe,
    isActive: () => started,
    HOURS,
  };
})();
