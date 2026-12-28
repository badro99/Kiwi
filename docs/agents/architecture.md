> Full text of CLAUDE.md section 5, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 5. Architecture pointers

- `assets/i18n.js` · captured-originals i18n (FR captured from DOM, EN/AR in the `T`
  dict). `data-i18n="key"`; `data-i18n-attr="placeholder:key"` for attributes.
  **The caisse does not use this.** `kiwi-caisse.html` has its own engine,
  `assets/caisse-lang.js`, and its English and Arabic words live in
  `assets/caisse-lang-words.js` (add a phrase there): a French till never loads
  them, tests read both through `tools/caisse-lang-source.cjs`.
- `assets/interactive.js` · global click delegation on `[data-action="..."]`, routed
  through `Kiwi.handlers[name]`. Modals/drawers via `Kiwi.modal/drawer/toast`.
  A guard keyed to named handlers protects only what it names — sweep the whole
  `Kiwi.handlers` map when adding one.
- `assets/dateRange.js` · single source of truth for the dashboard's selected date
  range and all per-range data. Subscribers re-render when the range changes.
  Note *Rapport journalier* reads a different well and is empty on demo by design.
- `assets/venues.js` · venue/tenant identity, slugs, and the transient ids (`own`,
  `scoped`) used by operator view.
- `assets/live-link.js` · Live Link sales feed → `KiwiSales` → dashboard KPIs.
- `assets/pos-dispatch.js` · lazy REGISTRY for the `pos-*` verticals.
- `assets/features.js` · feature handlers (Zakat, Sadaqa, Kiwi Compte, Capital,
  Diaspora, Loyalty, Agent Mode, Payment Links).
- `assets/pages.js` / `assets/pages-pro.js` · sidebar destination drawers
  (Transactions, Terminaux, Règlements, Conformité, Équipe, Tables, Menu, KDS, Stock,
  Payroll, Reservations).

**Two clocks.** The till groups on a **5 h business day**, not midnight. Anything
that says "today" must use the same boundary or the numbers won't agree between the
caisse and the dashboard.

**Rendering under a poller.** A ticking server field inside a render signature
rebuilds the page under the user's cursor, and a DOM rebuild inside `pointerup`
swallows the click. Verify interactions with real clicks — synthetic events
false-pass.

---

