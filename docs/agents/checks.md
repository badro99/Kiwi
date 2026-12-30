> Full text of CLAUDE.md section 3, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 3. The rituals that fail silently

Stamps, the service-worker generation and the gate below are the repo's most
expensive class of bug: the page returns 200, the console stays empty, and your fix
simply doesn't appear.

**Asset version stamps.** `dashboard.html` and `kiwi-caisse.html` pin assets as
`assets/foo.js?v=NNNN` (CSS too). Editing a file without bumping its stamp means
every returning browser keeps the old copy — the URL is byte-identical, so it's never
refetched. Worse, `kiwi-sw.js` serves stale-while-revalidate, so a returning browser
runs the OLD file on the FIRST load after a deploy. Bumping the cache doesn't beat
this; **changing the URL does.** A stamp lives in up to three places that must all
agree: the shell tag, the matching entry in `kiwi-sw.js`'s `SHELL` precache list, and
— for lazily loaded POS verticals — the `rev` field in `assets/pos-dispatch.js`'s
REGISTRY. Bumping *some* of them is worse than bumping none;
`tools/pwa-shell-test.js` goes red and takes `check.js` with it.

**Don't move a stamp by hand. Run the tool:**

```bash
node tools/bump-stamp.js assets/venues.js assets/tokens.css
```

It finds every place that stamp lives, moves them together, and re-seals
`tools/asset-stamps.json` — the manifest pairing each stamped asset with a hash
of its content. `tools/stamp-drift-test.js` (wired into `check.js`) fails the
build when a file's content moved and its stamp didn't, which is the one failure
mode no amount of cross-file comparison can see: nothing *diverges*, everything
is consistent — on the old URL. `--sync` re-seals without bumping; `--all` bumps
every asset whose content changed.

**Service-worker cache generation.** Bumping it costs four files, not one: `CACHE` in
`kiwi-sw.js` plus the `register('/kiwi-sw.js?v=NNN')` call in **all three** PWA
bootstraps (`assets/dashboard-pwa.js`, `assets/caisse-pwa.js`,
`assets/employee-live.js`). Editing those three changes their content, so each then
needs its own `?v=` stamp moved — one generation bump cascades to ~10 file touches.
**Don't do it by hand either:** `node tools/bump-stamp.js --sw` moves the generation in
all four files and then bumps the three bootstraps' own stamps in the same run.
`tools/platform-ops-test.mjs` asserts the generation as a **floor** (`>=`), never a
pin; don't "fix" a red run by pinning it.

**The pre-commit hook catches the rest.** Run `sh tools/install-hooks.sh` once per
clone (hooks aren't versioned; the installer chains any existing hook such as
graphify's post-commit). It exports the **index** to a scratch directory and runs
`tools/stamp-drift-test.js` there — so it judges exactly what you are committing,
and another session's unstaged edits can neither block you nor rescue you. It never
modifies or stages anything: on a red it prints the `bump-stamp` command to run.
One subtlety it names for you: `bump-stamp` seals `tools/asset-stamps.json` from the
working tree, so an asset a *concurrent session* edited but did not stage enters the
manifest you stage — the hook refuses and names that file; stage it if it's yours,
else `KIWI_SKIP_STAMP_HOOK=1` for that one commit.

**Adding, moving or removing a route file under `functions/`?** Run
`node tools/build-fast-routes.mjs` and commit `functions/_fast-routes.js` with
it. The root middleware calls static routes directly from that table (the Pages
router cost most of our Workers CPU, `docs/ops/CPU.md`); a deleted route still
listed there fails the Pages build. The gate and the pre-commit hook refuse a
stale table.

**The gate is `node tools/check.js`.** It parses every `assets/*.js`, checks that
every `data-action` in HTML is handled, that every `data-i18n` key exists in EN + AR,
bans `background:var(--ink)` and secret-shaped strings — then runs every test file
it names (about 900: i18n, live-link, agent, stock, orderpro, KPI ledger, RTL
numbers, PWA shell, D1 schema, …). **A test file on disk that `check.js` doesn't name guards
nothing.** If you add a suite, wire it in, and put it in `tools/` (a test anywhere else
is refused). A suite that greps files instead of calling the code is refused too, at the
commit (`tools/hooks/pre-commit`, 2026-12-23). On the full gate, naming is not enough:
every `tools/*test*` file must actually be started by that run (or replayed from a pass with the same inputs), and every
mandatory French coverage cell must be *reached*: `tools/coverage-probe.mjs` turns each
`// coverage:` annotation into a run-time record (2026-10-27). And a red run isn't automatically yours —
prove a failure is pre-existing by running it in a detached worktree at the untouched
base before you chase it.

**Gates run only when the owner asks (owner, 2026-11-24, for every session and
every GPT job; this overrides every tier rule below).** "We run 20+ full gates
daily, which adds too much load on my Mac. We need to be smarter." So no
`check.js` run of ANY tier (full, fast, `--changed`) unless the owner asks for
one in the conversation. Instead, run only the test files your change touches
or adds (`node tools/<name>-test.mjs`), plus the cheap guards it can break
(`stamp-drift-test.js` after a stamp move, `d1-migrations-test.mjs` after a
schema change, `fast-routes-test.mjs` after a route change,
`file-size-ratchet-test.mjs` when a pinned file grew). Push after those pass;
say in your report that no gate ran. When the owner asks for a gate, bundle
everything pending into that one run. Never start a gate while another
session's gate is running.

**Three tiers, for when the owner asks for a gate (owner, 2026-10-23):**
- **Between edits: `npm run check:changed`** (`node tools/check.js --changed`).
  It runs only the child tests your working tree can affect, plus every
  in-process check (syntax, data-action, i18n keys, secrets): seconds to a
  couple of minutes instead of a full run. A test is selected when it is a
  changed file, when it touched a changed file the last time it passed (the
  parallel pool records every import and fs read through `tools/dep-trace.cjs`
  into `kiwi-test-deps.json` in the temp dir), or when its source names the
  file. A change that only moves stamps selects the stamp suites. A browser
  suite runs when it names the file; one that only loaded it with its page is
  listed and left to the full gate (`--browsers` runs it now; `--no-browsers`
  leaves every browser suite, for a sandbox without Chromium such as GPT's). `--base <ref>`
  compares against a merge base instead of HEAD. On a fresh machine the map is
  empty and selection falls back to names until one fast or full run records it.
- **`npm run check:fast`** skips every browser suite (about 190 of ~900; a
  suite that reaches Chromium through a local harness such as
  `surface-matrix-lib.mjs` counts as one).
- **Which tier to ask for** (owner, 2026-10-24; since 2026-11-24 only once
  the owner has asked for a gate):
  - **Full gate** (`npm test` / `npm run check:full`) for merges of several
    branches, and for anything touching money, auth, the database schema or
    the service worker / offline cache.
  - **`npm run check:changed -- --browsers`** for one small, contained fix
    (one file or one feature, like a bridge or copy fix) or docs: the tests
    the change can affect, browser suites included.
  - **Nothing** for text-only or scorecard-only changes outside the app.
  Bundle merges so one full gate covers several branches. On 24 October the
  full gate caught four failures (two of them browser-only) after GPT's own
  targeted checks had passed, so do not skip it for merges.

**Browser locales (owner decision, 26 Oct 2026).** Browser suites run French only
by default. Set `KIWI_LOCALES=fr,en,ar` for a full multilingual pass before
shipping changes to Arabic/RTL layout or translations. Static translation and
language completeness checks still cover every language.

A suite counts as slow (browser) by reading its source and the local files it
imports (puppeteer, browser-trace, Chromium, Playwright, Chrome), not its
filename (`tools/check-guard.js`).

**Suites stay fast (CPU ratchet).** After the parallel run, check.js compares
each suite's node CPU time (every process it starts included) with
`tools/suite-cpu-baseline.json`: a pinned suite fails past twice its pin plus
15 s, any other suite past 30 s. Pins only come down
(`KIWI_UPDATE_CPU_BASELINE=1`); never raise one to make a red go away. When a
suite is slow, profile it (`node --cpu-prof`) before touching it. The first
pass (23 October) found the same four causes again and again, so look for them
first: a fixture rebuilt per case (build the schema once, copy it with
`DatabaseSync.serialize()`/`deserialize()`), a deliberate cost paid in a case
that does not test it (a million-round key derivation in a behaviour case), a
regex that restarts at every character, and production code that rebuilds an
`Intl.DateTimeFormat` per call (it cost the server too). Browser suites reuse
one browser and one page per locale and viewport instead of relaunching.

**Every tier runs in parallel by default.** Before its sections start, check.js
reads every test file it names and runs them side by side (`tools/check-pool.js`,
up to 8 at a time, 3 browsers rising to 5 once the node suites are done (`KIWI_CHECK_BROWSER_JOBS_IDLE`), longest first from the last run's timings), then
replays its sections in order against those results: same output, same verdict.
Only a pass is reused; a test that failed in parallel runs again alone at its
usual place, so a red still means red. `KIWI_CHECK_JOBS=1` is the old serial
run, `KIWI_CHECK_JOBS` / `KIWI_CHECK_BROWSER_JOBS` tune it. A new suite only has
to be named in check.js to be prefetched, like before.

**A pass is reused when nothing it read changed** (2026-10-26). After a test
passes in the pool, `tools/check-pool.js` keeps a key in the temp dir
(`kiwi-pass-cache.json`): the content of the test and of every repo file it
read, copied, listed or probed (`tools/dep-trace.cjs`), plus Node, the `app/`
lockfile, the tracer and every `KIWI_*` setting. A later run with the same key
replays that pass and its output instead of running the test, and prints
`N test files reused`. Never reused: a pass from another day or over 24 h old,
a test that starts a program other than node (git, sqlite3, a shell: their
reads are invisible to the tracer), a test that just failed, a run that exited
0 but printed `○ skip` or `○ … not run` (why it skipped, such as Chromium not
starting under load, is invisible to the tracer too).
`KIWI_PASS_CACHE=0` runs everything. A reused pass has no CPU time, so the CPU
ratchet only measures what ran. If a test reads something the tracer cannot
see (a non-repo file, the network) and a stale pass is replayed, run with
`KIWI_PASS_CACHE=0` and teach the tracer, don't add exceptions in the test.
`tools/pass-cache-test.mjs` holds the rules.

**New browser suites use `tools/browser-trace.mjs`.** Run each scenario through
`suite(name).run()` and `t.watch(page)`: a failure then writes
`.kiwi/results/<suite>/<test>/trace.md` (steps, every page load and the script
that started it, console errors, 4xx/5xx, screen, accessibility tree) and
prints its path, which check.js shows. A launch or navigation timeout exits 3,
and check-guard runs that suite once more before calling it red. Staff codes go
through `secretFromEnv()` + `fillSecret()`, never a string. `expectScreenshot()`
compares against `tools/__screenshots__/`; `KIWI_UPDATE_SNAPSHOTS=1` rewrites a
baseline you meant to change. The AI bug-bash pilot in `tools/agent-e2e/` is
**parked: the owner will not pay for its model tokens. Do not run it.**

**Property and accessibility suites.** `tools/money-properties-test.mjs` runs
fast-check against the real boutique pricing and revenue code and the real
store-credit ledger; `tools/a11y-browser-test.mjs` runs axe-core on the landing,
the demo dashboard, the onboarding wizard and the demo till. Both packages are
dev dependencies of `app/` (next to puppeteer-core), so the root `package.json`
stays dependency-free: `npm --prefix app ci` once per clone. Without them
every property suite prints `○ skip` and exits 0, so the full gate now refuses
to start (a fresh worktree passed it with no money property run, 22 October):
in a worktree, `ln -s <main checkout>/app/node_modules app/node_modules`.
Every tier now refuses (the fast tier used to only warn, 2026-10-27);
`KIWI_ALLOW_PROPERTY_SKIP=1` runs the rest knowingly, and that run ends red, as does
any run where a suite printed `○ skip … unavailable`. The money suite keeps a short list of **known** properties, defects
already logged and awaiting a decision or fix: they print their counterexample
without failing, and say `! known … tient maintenant` once they hold. When you
see that, move the property to `strict()`, or the guarantee is lost. The a11y
suite fails on any serious violation above `tools/a11y-baseline.json`; lower the
baseline (`KIWI_UPDATE_A11Y_BASELINE=1`) when a fix brings a count down, never
raise it to make a red go away.

**The very large files stop growing** (2026-10-21). `tools/file-size-ratchet-test.mjs`
pins each file listed in `tools/file-size-baseline.json` at its size there, plus 50
lines of slack (200 until 2026-10-27; the files that had already used more are frozen
at their size in `frozen`), each stylesheet the same way (`cssLines`, +50),
and the three shells' `<script src>` counts plus 3. A bug fix fits; a new feature goes
in its own file. The same suite pins each stylesheet's `!important` count (+10, a new
stylesheet 25): they went from 573 to 1 182 in two months, every skin winning by force
over the one below, so new rules win by cascade instead. A pin only goes down: after a split, `KIWI_UPDATE_SIZE_BASELINE=1`
lowers it. Never raise one to make a red go away.
A file that is not pinned stays under 2 500 lines (5 000 until 2026-10-27).

**Coupling stops growing too** (2026-10-28). `tools/coupling-ratchet-test.mjs`
pins, per file under `assets/`, how many globals defined by OTHER files it reads
or writes (`window.X`, bare `Kiwi*` / `__kiwi*`), and the list of globals that
more than one file assigns (`tools/coupling-baseline.json`). A new file may touch
12; a pin only goes down (`KIWI_UPDATE_COUPLING_BASELINE=1` after a clean-up); a
global never gains a second writer. Splitting a file without cutting what it
shares does not lower anything here.

**Prod D1 changes through `wrangler d1 migrations`** (since 2026-10-19,
`docs/ops/MIGRATIONS.md`). Changing `schema.sql` means adding the next
`migrations/NNNN_name.sql` in the same commit — `node tools/d1-migrations.mjs
--draft` writes it, and `tools/d1-migrations-test.mjs` (fast tier) fails the gate
when migrations applied to an empty DB differ from `schema.sql`. Old dated files
live in `migrations/legacy/`; never put a dated file back at the top level,
wrangler would apply it. The test cannot see prod: until someone runs
`npx wrangler d1 migrations apply kiwi-sales --remote -c wrangler.d1.toml`, prod
still lags, so query the live DB (`node tools/d1-schema.mjs`) before assuming a
table exists. Agents never apply to prod; the owner does.
Code that reads a table before its migration is applied goes red every night on
GitHub (22 and 23 Dec 2026) unless it is declared as pending in
`docs/ops/SCHEMA-FALLBACKS.md` and `tools/schema-fallback-baseline.json`; the
pre-commit hook now refuses it.

**A screen behind a code?** Open the test copy: `npm run shop` (or
`npm run shop -- --type boutique`, `--plan basic`). It runs the real server and
screens on this Mac with an invented shop, on `localhost` only. Sign in and type
the codes by hand, as a merchant would: the e-mail, password and codes are in the
`.kiwi/test-shop-<port>.json` it names, made up at each launch, erased when it
stops (Ctrl-C, or by itself after 4 hours). Read them there; never put them in a
reply or a commit. From the dashboard, « Caisse connectée » opens the till, the
kitchen screen and the server app. It starts with no sales. Each launch has a new
port, so there is no old service worker or paired till to clear. Real shops are
still off limits: there, their own people type their codes.

**Verifying locally?** Unregister the service worker *and* `caches.delete()` every
key first, or you'll test a stale shell. Confirm what actually loaded with
`performance.getEntriesByType('resource')` rather than trusting a reload.
**Verifying prod?** `kiwi-os.com` serves the account gate to `curl` at HTTP 200 —
check the GitHub Pages mirror instead, or use a real browser session.

---

