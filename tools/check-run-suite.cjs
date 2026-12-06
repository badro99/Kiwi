/* tools/check-run-suite.cjs · one child test, one gate section (tools/check.js).
 * The same nine lines were pasted for every suite the gate names on its own;
 * check.js is pinned (tools/file-size-ratchet-test.mjs), so they live here.
 * cp.spawnSync is read at call time: check-guard.js prefetch() replaces it with
 * the parallel pool's replay, and the suite's file name stays a literal in
 * check.js, which is how the pool finds it. */
const cp = require('child_process');
const path = require('path');

module.exports = function suiteRunner({ ROOT, ok, fail, section }) {
  /* label(n): the green line, n = the ✓ count of the suite's output less `skip`. */
  return function runSuite(title, file, label, skip = 0) {
    section(title);
    const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools', file)], { encoding: 'utf8' });
    const out = (r.stdout || '') + (r.stderr || '');
    if (r.status === 0) ok(label((out.match(/✓/g) || []).length - skip));
    else fail(`${file} exited ${r.status} — ${out.trim().split('\n').slice(-3).join(' | ')}`);
  };
};
