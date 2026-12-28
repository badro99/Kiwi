> Full text of CLAUDE.md section 2, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 2. Tech stack — real product, best tool for the job

**This is a real, working product with paying merchants — not a mock/pitch demo.**
Build features to actually work, backed by real infrastructure. Where a surface is
still placeholder data, that's tech debt to replace, not the intended end state.

- **Frontend: no locked stack.** The vanilla-only rule is **lifted** (owner's call,
  2026-08-13). A build step, a bundler, TypeScript, a framework, a test runner — all
  are allowed where they make the product better. Pick the best tool and say why in
  the commit.

  **What "best" means here, in practice.** The existing surfaces (`dashboard.html`,
  `kiwi-caisse.html`, `kiwi-serveur.html` and the files in `assets/`) are shipped,
  load-bearing, and carry live merchant data. Each shell pulls dozens of
  `<script src>` tags into the global namespace (the size ratchet in §3 pins the
  counts).
  Rewriting a working surface is not automatically an improvement — it's a
  migration, with its own risk, and it needs a reason beyond taste. So:
  - **New, self-contained surfaces** — build them however is genuinely best.
  - **Tooling that touches no runtime code** (test runners, type-checking, linting,
    a bundler for new code) — adopt freely. This is the fastest win, and the historic
    no-dependency rule was costing us real test coverage.
  - **Rewriting an existing shipped surface** — allowed, but plan it, stage it, keep
    the old path until the new one is verified against real data, and never do it as
    a side effect of another task.

  **The root `package.json` declares no dependencies** — no root `node_modules`,
  no root lockfile. It is a script index, not a build (`npm test`, `check:*`,
  `stamp`, `dev`, `db:*`, `load:*`; read its `scripts` for the list). Test-only
  dev dependencies (puppeteer-core, fast-check, axe-core) live in `app/`, with
  their own lockfile — see "Property and accessibility suites" in §3. It sets no `"type"`, which is why running an ES-module file under
  `functions/` prints a `MODULE_TYPELESS_PACKAGE_JSON` warning — noise, not a
  failure; do not "fix" it by adding `"type": "module"` without checking every
  CommonJS caller first.

  So the root stays dependency-free, and it is worth keeping. If you
  introduce tooling that genuinely needs packages, that's the step that changes
  this — add a lockfile, and keep the deploy producing static-hostable output for
  Cloudflare Pages + GitHub Pages (artefacts committed or built in CI). Both
  mirrors in §1 must keep working.
- **Real backend (live):** Cloudflare Pages Functions + D1 (`functions/`,
  `schema.sql`) — accounts/auth, Live Link sales, operator console, caisse↔dashboard
  pairing. See `docs/ops/LIVE_LINK.md` / `docs/ops/ADMIN.md`.
- **Real hardware, three transports.** ESC/POS jobs reach a thermal printer via the
  native **Kiwi Printer Bridge** (`bridge/`) on desktop, **and** directly from the
  browser over **Web Bluetooth** and **WebUSB** (`assets/printer-bridge.js` —
  `navigator.bluetooth.requestDevice`, `navigator.usb.requestDevice`, with
  `navigator.usb.getDevices()` re-acquiring a once-granted device). **Plus a
  fourth, outbound-only transport for iPads/tablets:** the caisse deposits the
  ESC/POS job on `/api/print/jobs` and the counter's bridge (paired once by a
  6-digit code, `functions/api/print/`, bridge ≥ 1.4.0) polls and prints it —
  the CloudPRNT model. Don't propose building browser printing or "bridge on
  the LAN with a self-signed cert"; both questions are settled. Hardware I/O
  lives behind `window.KiwiHardware` / `window.KiwiPrinter`
  (`assets/caisse-hardware.js`, `assets/escpos.js`).
- **Persistence:** `localStorage` for client state (`kiwiLang`, `kiwiTheme`,
  `kiwiMode`, `kiwiDateRange`, `kiwiRevCompare`, `kiwiPrinterCfg`, …); D1 for
  server-authoritative data.
- **Fonts:** Inter Tight (400–800) carries all Latin UI and editorial emphasis; IBM Plex Sans Arabic carries Arabic; JetBrains Mono is reserved for codes and tabular technical data. All emphasis is upright.

When you add a capability, prefer a real implementation with a fail-soft path (works
degraded when the backend/hardware isn't reachable) over a pure mock — the caisse
pairing and printer bridge both follow this pattern.

---

