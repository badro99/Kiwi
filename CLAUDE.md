# CLAUDE.md · operating rules for AI agents on Kiwi

This file holds the rules. The reasons, history and how-to are in `docs/agents/`:
**read the matching file before you work in that area.** Put new detail there, not
here, and keep this file under 200 lines.

Resuming work? Read `docs/handoffs/HANDOFF.md` first. All other documents live under
`docs/` (see `docs/README.md`); only `README.md` and this file stay at the root.
`AGENTS.md` is a gitignored file written by a plugin and holds no project rules.

## 1. Ship to both GitHub mirrors · `docs/agents/shipping.md`

- Push `main` to **both**, by URL (remote names get reshuffled):
  `https://github.com/zaka33333-hash/Kiwi.git` (Cloudflare Pages builds kiwi-os.com) and
  `https://github.com/badro99/Kiwi.git` (GitHub Pages and the partner's copy).
- After any edit: `git add` specific paths (**never `git add -A`**, never the `* 2.*`
  iCloud copies), commit as `<scope> · <what changed>` with your `Co-Authored-By:`
  footer, push both. One commit per turn for iterations; no commit for reads only.
- Never leave files staged. Never force-push. Never `git checkout --ours/--theirs` on a
  content conflict. Blocked by another session's files: use a worktree, never stash.
- Never push a broken state. Never commit secrets (keys, passwords, tokens, `.env`).

## 2. Stack · `docs/agents/stack.md`

- A real product with paying merchants. Build things that work, on real
  infrastructure, with a fail-soft path when the backend or hardware is unreachable.
- No locked stack. Say why in the commit. Rewriting a shipped surface needs a reason,
  a staged plan and the old path kept until verified; never as a side effect.
- The root `package.json` has no dependencies (test packages live in `app/`). Don't add
  `"type": "module"`. New packages need a lockfile and static-hostable output.
- Backend: Cloudflare Pages Functions and D1 (`functions/`, `schema.sql`). Client state:
  `localStorage`. Server truth: D1.
- Printing is settled (bridge, Web Bluetooth, WebUSB, relay through `/api/print/jobs`):
  don't propose browser printing or a LAN bridge with a self-signed certificate.
  Hardware sits behind `window.KiwiHardware` / `window.KiwiPrinter`.
- Fonts: Inter Tight (Latin), IBM Plex Sans Arabic, JetBrains Mono for codes. Upright only.

## 3. Rituals that fail silently · `docs/agents/checks.md`

- **Gates run only when the owner asks.** No `check.js` run of any tier otherwise. Run
  only the test files you touch or add, plus the guards your change can break:
  `stamp-drift-test.js`, `d1-migrations-test.mjs`, `fast-routes-test.mjs`,
  `file-size-ratchet-test.mjs`. Say in your report that no gate ran. Never start a gate
  while another session's gate runs. Asked for one: read the tiers in `checks.md`.
- **Stamps:** never move one by hand. `node tools/bump-stamp.js <assets…>`; for the
  service-worker generation, `node tools/bump-stamp.js --sw`.
- Once per clone: `sh tools/install-hooks.sh` and `npm --prefix app ci` (in a worktree,
  `ln -s <main checkout>/app/node_modules app/node_modules`).
- Route file added, moved or removed under `functions/`:
  `node tools/build-fast-routes.mjs`, commit `functions/_fast-routes.js`.
- Schema change: `migrations/NNNN_name.sql` in the same commit
  (`node tools/d1-migrations.mjs --draft`), never a dated file at the top level of
  `migrations/`. **Agents never apply to prod.** Query the
  live DB before assuming a table exists; declare a not-yet-applied table in
  `docs/ops/SCHEMA-FALLBACKS.md` and `tools/schema-fallback-baseline.json`.
- New tests go in `tools/`, are named in `check.js`, and call the code (no grep-only
  suites). Browser suites use `tools/browser-trace.mjs` (staff codes only through
  `secretFromEnv()` + `fillSecret()`) and run in French; set
  `KIWI_LOCALES=fr,en,ar` for Arabic/RTL or translation changes.
- A red run isn't automatically yours: reproduce it on the untouched base first.
- Ratchets (file size, `!important`, coupling, suite CPU, a11y): **never raise a
  baseline to make a red go away.** New features go in their own file.
- The `tools/agent-e2e/` pilot is parked (paid tokens). Don't run it.
- A screen behind a code: `npm run shop` opens an invented shop on `localhost` whose codes
  you may type. Read its codes in the file it names.
- Verifying locally: unregister the service worker and delete all caches first.
  `curl` on kiwi-os.com only sees the account gate.

## 4. Brand and design, locked · `docs/agents/brand-and-design.md`

- **Tills (caisse, kitchen, team app, guest ordering) are Design 2027 only.** Build on
  `assets/kit/*.js` and `assets/caisse/till-frame.js`; a change made only in an old
  modal reaches no client. Logic stays shared, outside the skin. The old skin is a
  fallback: keep it working, add no new UI there. In the demo add `&skin=2027`.
- The dashboard keeps its own screens. Every page but home follows
  `docs/specs/page-template.md`; changing a label never changes a field `name` or key.
- Colours from `assets/tokens.css` (`--atlas`, `--riad`, `--mint` ≤5%, `--paper`,
  `--ink`). No new accents, no pure `#fff` background, no bold display weights, no
  emojis in titles or CTAs, don't rebuild the design system. Need a brighter accent:
  add a token, don't brighten `--atlas`; a reused property name fails silently.
- Type is roman, **never italic**. No U+2014 em dashes in user-facing copy.
- New tab or pill group: the liquid lens (`assets/liquid-lens.js`).
- Icons: vendored Google Material Symbols only (`assets/icons/material/`), filled with
  `currentColor`; never hand-draw or edit a path.
- The dashboard stacks three skins and two dark systems: measure what actually paints.

## 5. Architecture pointers · `docs/agents/architecture.md`

- `assets/i18n.js` dashboard words; the caisse uses `assets/caisse-lang.js` and adds
  phrases to `assets/caisse-lang-words.js`.
- `assets/interactive.js` `[data-action]` delegation → `Kiwi.handlers`; a guard added to
  named handlers protects only those, so sweep the whole map.
- `assets/dateRange.js` date range · `assets/venues.js` tenants · `assets/live-link.js`
  sales feed · `assets/pos-dispatch.js` verticals · `assets/features.js` ·
  `assets/pages.js` and `assets/pages-pro.js` dashboard drawers.
- **Two clocks:** the business day starts at 05:00, not midnight, everywhere.
- **Rendering under a poller:** a ticking field in a render signature rebuilds under the
  cursor, and a rebuild inside `pointerup` swallows the click. Test with real clicks.

## 6. Tenant and client-data safety · `docs/agents/data-safety.md`

- Merchant books are **real production records**. Never reset or hand-edit them.
- **Amira Cafe** (restaurant venue only, not the Boutique or Maison) is the testing
  account: label orders `TEST KIWI`, reverse them through the product, verify cleanup.
- Client state is account-scoped (`kiwiAccountKey`): **namespace, don't wipe**. A till
  can change merchant by pairing with nobody signing in. Gate demo data on
  `KiwiEnv.isReal()`.
- **Never log, print, commit or record credentials**: merchant, staff or caisse PINs,
  pairing codes, passwords. `team` and `employee-access` documents hold codes.
- Paired tills can read every `store.js` feature. Anything credential-shaped goes in
  `REDACT`, and whoever may not read a secret must not be able to write its document.
- A four-digit code is compared **server-side only**, by the three verifiers in
  `functions/auth/_lib.js` (`verifyStaffPin`, `verifyAccountPin`,
  `findEmployeeCredential`). Never write your own comparison.
- Never bypass the account gate programmatically; real merchants' staff type their own
  codes. Demo surfaces and Amira Cafe are the only exceptions (enter codes through the
  normal UI; still never print or log them).
- First deploy and key rotation: `PIN_PEPPER` before anything seals
  (`docs/ops/STAFF_CODES.md`).

## 7. Offers and focus · `docs/agents/offers.md`

- Basic 150 MAD/month (99 on the annual plan) · Plus 300 (249) · Pro 399 (349) ·
  Ultra 1 499 (no annual) · Ultimate on quote. Restaurant features start at Pro.
- Copy: `content/landing-pricing.json`, then `node tools/build-site.mjs --out .`.
- Kiwi Pay, Banking and Investing are later phases: don't add them unless asked.
- Nothing internal (financials, asks, projections) in external material.

## 8. graphify · `docs/agents/graphify.md`

- To find where something lives or what a change touches: `graphify query "…"`,
  `explain`, `path`. Not for a file you can already name. No graph in worktrees; it can
  be stale. Keep `.graphifyignore`. The doc/PDF pass uploads content: rotate the
  plaintext PINs in some markdown files first.

## 9. This checkout · `docs/agents/environment.md`

- Work in `/Users/zaka/Developer/kiwi`, never an iCloud-synced folder.
- Several Claude and Codex sessions share it: leave others' files alone, stage by path,
  don't stash.
- `origin/main` is often far ahead: diff against it before "fixing" something stale.
