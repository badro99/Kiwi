/* Kiwi · the sample shops tell one story.
 *
 * The café has a menu: the very dishes its sample tickets sell (assets/demoClock.js › card), with their
 * prices and their photos, so the menu, the orders and the reports tell one story. Put there once, through the menu's
 * own doors (KiwiMenuStore): from then on it is an ordinary menu, to rename, reprice or empty.
 * The boutique's « Vendu » reads the same tickets as its home and its orders. Never in a real shop. */
(() => {
  'use strict';
  const KEY = 'kiwiSkySampleMenu', SHOP = 'cafeAtlas', root = document.documentElement; if (!root.classList.contains('kiwi-local-demo')) return;
  const S = () => window.KiwiMenuStore, here = () => S() && window.KiwiDemoClock && window.KiwiVenue && window.KiwiVenue.getVenue() === SHOP && !window.KiwiEnv.isReal();
  const lang = () => ({ en: 1, ar: 2 })[root.lang] || 0, last = (L) => L[L.length - 1], words = (kind, id, all) => ['fr', 'en', 'ar'].forEach((l, i) => { if (all[i] !== all[lang()]) S().setI18nEntry(kind, id, null, l, { name: all[i] }); });
  const put = () => {
    if (!here()) return; try { if (localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch (_) { return; } if (!S().isEmpty(SHOP)) return; const at = new Map(), n = lang();
    window.KiwiDemoClock.card(SHOP).forEach((x) => {
      if (!at.has(x.under[0])) { S().addCategory(x.under[n]); at.set(x.under[0], last(S().categories(SHOP)).id); words('cat', at.get(x.under[0]), x.under); }
      S().addItem({ name: x.all[n], price: x.price, catId: at.get(x.under[0]), photo: x.photo }); words('item', last(S().items(SHOP)).id, x.all);
    });
  };
  /* The tickets name a dish in the language on screen: the menu follows, except a name someone has rewritten. */
  const follow = () => {
    if (!here()) return; const n = lang(), card = window.KiwiDemoClock.card(SHOP), turn = (L, of, set) => L.forEach((o) => { const all = card.map(of).find((w) => w.includes(o.name)); if (all && all[n] !== o.name) set(o.id, all[n]); });
    turn(S().items(SHOP), (x) => x.all, (id, name) => S().updateItem(id, { name })); turn(S().categories(SHOP), (x) => x.under, (id, name) => S().renameCategory(id, name));
  };
  /* A ticket's number starts again every day: over several days, the day goes before it (D-123017). */
  const go = () => { put(); follow(); const D = window.KiwiSoldInsights, H = window.KiwiHomeChannels; if (D && H) D.sampleFrom((a, z) => (window.KiwiEnv.isReal() ? null : H.rows(a, z).map((r) => ({ ...r, ref: 'D-' + r.id.slice(10).replace(/-/g, '') })))); };
  go(); document.addEventListener('kiwi:dashboard-owners-ready', go, { once: true }); window.addEventListener('kiwi:venuechange', () => { put(); follow(); }); window.addEventListener('kiwi:langchange', () => setTimeout(follow));
})();
