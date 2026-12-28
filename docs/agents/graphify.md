> Full text of CLAUDE.md section 8, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 8. graphify — query the graph before you read the files

A knowledge graph is built **locally** into `graphify-out/`. It is **gitignored, not
checked in**, so a fresh clone or another machine has none — run `graphify update .`
to build it.

**Why this rule exists.** Several files here still run to thousands of lines
(`tools/file-size-baseline.json` lists them; `assets/venues.js` is the largest). One
speculative "let me just read it and see" on those burns context. The graph answers
*where does this live and what touches it* for a few hundred tokens.

**Use it for:** where a feature lives, what calls what, blast radius of a change,
which `pos-*` verticals share code, how two modules connect.

```bash
graphify query "how does the caisse reach the dashboard"
graphify explain "KiwiMenuStore"
graphify path "kiwi-caisse.html" "schema.sql"
```

**Don't use it for:** a file you can already name, a one-line edit, or reading a
function you are about to modify. Open the file. The graph orients you; it does not
replace reading the code you are changing. A `graphify` call you did not need costs
tokens like any other. It also does not exist inside git worktrees.

**Staleness is the real hazard.** A graph built from older code will answer
confidently about functions that no longer exist. A post-commit hook rebuilds changed
files automatically, but the hook is local to the clone (`.git/hooks/`), so another
machine has to run `graphify hook install` again.

`.graphifyignore` excludes the minified vendor bundles. Without it `three.min.js` and
`motion.min.js` dominate the graph and the hubs come back as `zi`, `Ue`, `Dt` instead
of our own module names. Don't remove it.

The doc and PDF pass sends content to a model backend. Code extraction is fully local
(tree-sitter AST, zero tokens). Several markdown files here still contain plaintext
merchant PINs, so rotate those before running any doc pass.

---

