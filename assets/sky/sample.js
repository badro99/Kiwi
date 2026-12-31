/* Kiwi · the sample shops tell one story.
 *
 * The café has a menu: the very dishes its sample tickets sell (assets/demoClock.js › card), with their
 * prices and their photos, so the menu, the orders and the reports tell one story. Put there once, through the menu's
 * own doors (KiwiMenuStore): from then on it is an ordinary menu, to rename, reprice or empty.
 * The boutique's « Vendu », the café's menu analysis and the real margin read the same
 * tickets as the home and the orders. Never in a real shop. */
(() => {
  'use strict';
  const KEY = 'kiwiSkySampleMenu', SHOP = 'cafeAtlas', root = document.documentElement; if (!root.classList.contains('kiwi-local-demo')) return;
  const S = () => window.KiwiMenuStore, here = () => S() && window.KiwiCost && window.KiwiDemoClock && window.KiwiVenue && window.KiwiVenue.getVenue() === SHOP && !window.KiwiEnv.isReal();
  const lang = () => ({ en: 1, ar: 2 })[root.lang] || 0, last = (L) => L[L.length - 1], words = (kind, id, all) => ['fr', 'en', 'ar'].forEach((l, i) => { if (i !== lang()) S().setI18nEntry(kind, id, null, l, { name: all[i] }); });
  /* its receipts say the VAT its reports count: ten per cent, included, unless someone has set the receipt */
  const tax = () => { const R = window.KiwiReceipt, c = R && R.config && R.config(SHOP); if (c && !c.updatedAt) R.saveConfig({ ...c, vat: { mode: 'rate', rate: 10, included: true } }, SHOP); };
  /* a browser that already holds the sample menu receives the dishes added since, once */
  const add = () => {
    try { if (localStorage.getItem(KEY + '2')) return; localStorage.setItem(KEY + '2', '1'); if (!localStorage.getItem(KEY)) return; } catch (_) { return; } const n = lang(), L = S().items(SHOP), C = S().categories(SHOP);
    window.KiwiDemoClock.card(SHOP).forEach((x) => { if (L.some((i) => x.all.includes(i.name))) return; const c = C.find((k) => x.under.includes(k.name)); if (!c) return; S().addItem({ name: x.all[n], price: x.price, catId: c.id, photo: x.photo }); const id = last(S().items(SHOP)).id; words('item', id, x.all); if (x.cost) window.KiwiCost.setItemCost(id, x.cost); });
  };
  const put = () => {
    if (!here()) return; tax(); try { if (localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch (_) { return; } if (!S().isEmpty(SHOP)) return; const at = new Map(), n = lang();
    window.KiwiDemoClock.card(SHOP).forEach((x) => {
      if (!at.has(x.under[0])) { S().addCategory(x.under[n]); at.set(x.under[0], last(S().categories(SHOP)).id); words('cat', at.get(x.under[0]), x.under); }
      S().addItem({ name: x.all[n], price: x.price, catId: at.get(x.under[0]), photo: x.photo }); const id = last(S().items(SHOP)).id; words('item', id, x.all); if (x.cost) window.KiwiCost.setItemCost(id, x.cost);
    });
  };
  /* The tickets name a dish in the language on screen: the menu follows, except a name someone has rewritten. */
  const follow = () => {
    if (!here()) return; const n = lang(), card = window.KiwiDemoClock.card(SHOP), turn = (L, of, set) => L.forEach((o) => { const all = card.map(of).find((w) => w.includes(o.name)); if (all && all[n] !== o.name) set(o.id, all[n]); });
    turn(S().items(SHOP), (x) => x.all, (id, name) => S().updateItem(id, { name })); turn(S().categories(SHOP), (x) => x.under, (id, name) => S().renameCategory(id, name));
  };
  /* A ticket's number starts again every day: over several days, the day goes before it (D-123017). What a dish cost
   * is written on its line, as a till writes it at the moment of the sale. */
  const rows = (a, z) => window.KiwiHomeChannels.rows(a, z).map((r) => ({ ...r, ref: 'D-' + r.id.slice(10).replace(/-/g, ''), server: r.staff, lines: r.lines.map((l) => ({ ...l, unitCost: l.cost / l.qty })) }));
  const lend = (a, z) => (window.KiwiEnv.isReal() ? null : rows(a, z)), desk = () => (window.KiwiRestaurantMenuWorkspace || {}).analysis;
  const go = () => { if (here()) add(); put(); follow(); if (window.KiwiSoldInsights) window.KiwiSoldInsights.sampleFrom(lend); if (desk()) desk().sampleFrom((shop, w) => (shop === SHOP ? lend(w.from || 0, w.to || Date.now()) : null)); };
  /* A month of sales, day by day, the day starting at five, as Dépenses reads it. */
  const month = (m) => {
    if (window.KiwiEnv.isReal()) return null; const [y, k] = m.split('-').map(Number), D = window.KiwiDayReport, day = new Map(), first = (a, b) => D.dayBounds(new Date(Date.UTC(a, b, 1)).toISOString().slice(0, 10)).from; /* the days of the shop, not those of this screen */
    let q = '', b = { from: 0, to: 0 }; /* a day's bounds are asked once, not once a ticket */
    rows(first(y, k - 1), Math.min(Date.now(), first(y, k))).forEach((r) => { if (r.ts < b.from || r.ts >= b.to) b = D.dayBounds(q = D.businessDay(r.ts)); day.set(q, (day.get(q) || 0) + Math.round(r.amount * 100)); });
    return { salesDays: [...day].map(([d, salesCents]) => ({ day: d, salesCents })), cashOuts: [], stockPayments: [], staff: [] };
  };
  /* Two pages come only when they are opened: they ask as they arrive. */
  /* the forecast of the sample names its dishes in French only: here they carry the name the menu gives them, in the language on screen */
  const called = (t) => { const x = window.KiwiDemoClock.card(SHOP).find((c) => c.all[0] === t || c.all[0].startsWith(t + ' ') || t.toLowerCase().endsWith(c.all[0].toLowerCase())); return x ? x.all[lang()] : t; };
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'names' && here()) e.detail.take(called); if (e.detail.page === 'marge') e.detail.take(lend); if (e.detail.page === 'expenses') e.detail.take(month); });
  /* why the sample boutique's articles came back, in the language read */
  const WHY = { 'Taille': ['Size', 'المقاس'], 'Défaut · couture': ['Fault, stitching', 'عيب في الخياطة'], 'Cadeau non désiré': ['Unwanted gift', 'هدية غير مرغوبة'], 'N\'a pas plu': ['Did not like it', 'لم يعجبه'], 'Défaut · tache': ['Fault, stain', 'عيب، بقعة'] };
  if (window.KiwiSkyWords) ['en', 'ar'].forEach((l, i) => window.KiwiSkyWords.more({ [l]: Object.entries(WHY).flatMap(([k, v]) => [k, k.replace(' · ', ', '), k.replace(' · ', '، '), k.replace('\'', '’')].map((x) => [x, v[i]])) }));
  go(); document.addEventListener('kiwi:dashboard-owners-ready', go, { once: true }); window.addEventListener('kiwi:venuechange', () => { put(); follow(); }); window.addEventListener('kiwi:langchange', () => setTimeout(follow));
})();
