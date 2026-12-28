> Full text of CLAUDE.md section 1, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 1. Ship every change to both GitHub mirrors

The project owner's business partner needs constant access to the latest state, and
the two mirrors serve different jobs:

- **`https://github.com/zaka33333-hash/Kiwi.git`** — what **Cloudflare Pages** builds
  and deploys (kiwi-os.com).
- **`https://github.com/badro99/Kiwi.git`** — the **GitHub Pages** mirror and the
  partner's copy.

**Push `main` to both.** Never assume one push covered the other.

**Push by URL, not by remote name.** The remote names get reshuffled between clones
and sessions — in this checkout `origin` and `fork` both point at zaka33333-hash and
`upstream` at badro99, but that is not stable. Run `git remote -v` and push to the
URL you actually want.

After **any edits** to files in this repo:

1. `git add` the changed files — **specific paths, never `git add -A`.** Another
   session is often working in this same checkout, and `-A` will absorb its
   half-finished work into your commit. The `* 2.*` files (`CLAUDE 2.md`,
   `dashboard 2.html`, …) are iCloud conflict copies — never stage them.
2. `git commit` with a message in the format `<scope> · <what changed>`
   (e.g. `dashboard · redesign revenue chart tooltip`).
3. Push `main` to both URLs above.

**Never leave files staged at the end of a turn.** A concurrent session's commit
will absorb anything sitting in the index. `git status` before you finish.

**Never force-push.** Fetch and rebase, or merge `--ff-only`. If a rebase conflicts,
read what upstream wrote before resolving — do not `git checkout --ours/--theirs` on
a content-conflicted file.

**If a merge or rebase is blocked by another session's uncommitted files, isolate in
a worktree** rather than stashing — the stash will swallow their work.

### If a local main clone exists
Older instructions referenced a second working copy at
`/Users/badrosonair/Documents/kiwi`. **It does not exist on every machine.** Check
before using it (`ls -d /Users/badrosonair/Documents/kiwi`); if it's absent, the two
GitHub pushes are the whole job and nothing is being skipped.

### Exceptions (don't commit in these cases)
- **Iteration within one turn.** If the user pivots mid-turn ("make it green / no,
  red"), commit once at the end with the final state.
- **Exploration only.** Reads, greps, file inspection — no commit.
- **Broken state.** If an edit left the repo broken, fix it before pushing. If you
  can't, say so and don't push.
- **Secrets.** If a commit would include anything resembling an API key, password,
  token, `.env`, or credentials — stop and flag it. Never commit secrets. Several
  markdown files here still contain plaintext merchant PINs; rotate before any tool
  pass that uploads document contents.

### Commit author identity
Repo-local config sets the author as `Badr-Eddin Bakkioui <badromail9@gmail.com>`
(in `.git/config`). Append the `Co-Authored-By:` footer for the model running the
session, e.g. `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

---

