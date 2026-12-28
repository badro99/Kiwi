> Full text of CLAUDE.md section 9, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 9. This checkout's environment

- **Work in `/Users/zaka/Developer/kiwi`.** Keep code off iCloud-synced folders: an
  evicted file makes `read()` block forever at 0% CPU, so `git push` hangs silently.
  If a git command hangs, check which checkout you are in (`find .git -type f -flags
  +dataless`, `sample <pid> 3`) and look for a stale zero-byte `.git/index.lock`.
- **Multiple Claude/Codex sessions share this working tree**, plus a stack of
  `/private/tmp/kiwi-*` worktrees. Leave files you didn't change alone, stage by
  path, and don't stash to clear someone else's work.
- **`main` is ahead of most feature branches.** Before "fixing" something that looks
  stale in a branch file — including this one — diff it against `origin/main`; the
  fix has often already landed there.
