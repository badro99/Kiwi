# Sample data for the page template checker

The demo has no server: every `/api/` call answers 503, so a page filled by the
server shows only its "unavailable" screen. Merchants never see that one, they
see the full page. A file here gives the checker that full page.

One file per page, `<nav>.mjs`:

```js
export default {
  stores: ['boutique'],                       // demo shops it is checked in
  routes: {                                   // method + path, a body or (request) => ({ status, body })
    'GET /api/price-lists': { lists: [/* … */] },
  },
  storage: {},                                // optional localStorage
  prepare: async (page) => {},                // optional, before the page opens
  steps: ['[data-action="pl-open"]'],         // optional clicks to inner views, each checked and photographed
};
```

The checker visits the page a second time under the name `<nav>+data`, inner
views as `<nav>+data.1`, `.2`… All names and amounts are invented: never paste a
merchant's data. Include the awkward cases: a long name, a large amount, a zero,
a late row, an empty cell.
