#!/usr/bin/env node
/* check-guard · check.js must never hang on one child test, and two runs must
 * not drown the machine together (tools/check-guard.js).
 *   node tools/check-guard-test.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = require(path.join(ROOT, 'tools/check-guard.js'));
const cp = require('node:child_process');
const realSpawnSync = cp.spawnSync;

let passed = 0, failed = 0;
function ok(label, fn) { try { fn(); passed++; console.log(`  ✓ ${label}`); } catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n').slice(0, 8).join(' ')}`); } }

const dir = mkdtempSync(path.join(tmpdir(), 'kiwi-guard-'));
const hang = path.join(dir, 'hang-test.mjs');
writeFileSync(hang, 'setInterval(() => {}, 1000);\n');
const quick = path.join(dir, 'quick-test.mjs');
writeFileSync(quick, 'console.log("fine");\n');

guard.install({ timeoutMs: 400, log: () => {} });
ok('a call with no timeout gets one and a hung child is killed', () => {
  const t0 = Date.now();
  const r = cp.spawnSync(process.execPath, [hang], { encoding: 'utf8' });
  assert.ok(Date.now() - t0 < 5000, 'returned promptly instead of hanging');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /hang-test\.mjs TIMED OUT after \d+s and was killed/);
});
ok('a normal child is untouched', () => {
  /* Its own guard with a realistic cap: 400 ms is the hang test's budget, and
     a node cold start under a release gate plus xcodebuild took longer than
     that, failing build 37 on a child that was never hung. */
  cp.spawnSync = realSpawnSync;
  guard.install({ timeoutMs: 30000, log: () => {} });
  const r = cp.spawnSync(process.execPath, [quick], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /fine/);
  assert.doesNotMatch(r.stderr || '', /TIMED OUT/);
});
ok('an explicit timeout from the call site is respected', () => {
  const seen = [];
  const spy = guard.install({ timeoutMs: 400, log: () => {}, spawnSync: (c, a, o) => { seen.push(o.timeout); return { status: 0, stdout: '', stderr: '' }; } });
  spy(process.execPath, [quick], { timeout: 123456 });
  spy(process.execPath, [quick], {});
  assert.deepEqual(seen, [123456, 400]);
});
ok('a test that fails on the environment (exit 3) runs once more and can recover', () => {
  const flaky = path.join(dir, 'flaky-test.mjs');
  const mark = path.join(dir, 'flaky.mark');
  writeFileSync(flaky, `import fs from 'node:fs'; if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, '1'); process.exit(3); } console.log('second time fine');\n`);
  cp.spawnSync = realSpawnSync;
  const msgs = [];
  guard.install({ timeoutMs: 30000, log: (m) => msgs.push(m) });
  const r = cp.spawnSync(process.execPath, [flaky], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /first run exited 3 on the environment/);
  assert.ok(msgs.some((m) => /flaky-test\.mjs failed on the environment \(exit 3\), running it once more/.test(m)));
});
ok('exit 3 twice stays red and says why; exit 1 is never retried', () => {
  const env = path.join(dir, 'env-test.mjs');
  writeFileSync(env, 'process.exit(3);\n');
  const runs = [];
  const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: (c, a) => { runs.push(a[0]); return { status: /env-test/.test(a[0]) ? 3 : 1, stdout: '', stderr: '' }; } });
  const r = spy(process.execPath, [env], {});
  assert.equal(r.status, 3);
  assert.match(r.stderr, /env-test\.mjs failed on the environment twice/);
  runs.length = 0;
  const r1 = spy(process.execPath, [quick], {});
  assert.equal(r1.status, 1);
  assert.equal(runs.length, 1, 'an assertion failure ran once');
});
cp.spawnSync = realSpawnSync;

/* ── one run at a time ─────────────────────────────────────────────────────── */
const lockFile = path.join(dir, 'kiwi-check.lock');
ok('a free lock is taken and released', () => {
  const release = guard.acquireLock({ file: lockFile, log: () => {} });
  assert.equal(readFileSync(lockFile, 'utf8'), String(process.pid));
  release();
  assert.equal(existsSync(lockFile), false);
});
ok('a lock left by a dead process is ignored', () => {
  writeFileSync(lockFile, '999999');
  const release = guard.acquireLock({ file: lockFile, log: () => {}, maxWaitMs: 1000 });
  assert.equal(readFileSync(lockFile, 'utf8'), String(process.pid));
  release();
});
const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
ok('a live holder makes the second run wait, then proceed after the cap', () => {
  writeFileSync(lockFile, String(holder.pid));
  const msgs = [];
  const t0 = Date.now();
  guard.acquireLock({ file: lockFile, log: (m) => msgs.push(m), maxWaitMs: 2500 });
  const dt = Date.now() - t0;
  assert.ok(dt >= 2000, `waited (${dt}ms)`);
  assert.ok(msgs.some((m) => /waiting/.test(m)), 'said it was waiting');
  assert.ok(msgs.some((m) => /running anyway/.test(m)), 'did not block forever');
});
holder.kill('SIGKILL');
ok('check.js installs the guard before running anything', () => {
  const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
  assert.match(src, /acquireLock\(\);\s*require\('\.\/check-guard'\)\.install\(\);/);
});

/* ── tiers : la couche rapide saute les suites qui pilotent un navigateur ── */
const browserTest = path.join(dir, 'drive-browser-test.mjs');
writeFileSync(browserTest, "import puppeteer from 'puppeteer-core';\nconsole.log('would launch');\n");
const plainTest = path.join(dir, 'plain-test.mjs');
writeFileSync(plainTest, 'console.log("plain ran");\n');
const cpTier = require('node:child_process');
ok('a test is slow when its source drives a browser, whatever it is called', () => {
  assert.equal(guard.isSlow(browserTest), true);
  assert.equal(guard.isSlow(plainTest), false);
  assert.equal(guard.isSlow(path.join(dir, 'missing-test.mjs')), false, 'an unreadable file is run, never skipped');
  assert.equal(guard.isSlow(path.join(ROOT, 'tools/native-premium-feel-test.mjs')), true, 'a browser suite without "browser" in its name');
  assert.equal(guard.isSlow(path.join(ROOT, 'tools/team-codes-at-rest-test.mjs')), false);
});
ok('the full tier runs a browser suite; the fast tier skips it by name and never skips a plain one', () => {
  const calls = [];
  const spawn = (c, a) => { calls.push(a[a.length - 1]); return { status: 0, stdout: 'ran', stderr: '' }; };
  const prev = process.env.KIWI_CHECK_TIER;
  try {
    delete process.env.KIWI_CHECK_TIER;
    cpTier.spawnSync = realSpawnSync;
    let w = guard.install({ log: () => {}, spawnSync: spawn });
    assert.equal(guard.tier(), 'full');
    assert.equal(w(process.execPath, [browserTest]).stdout, 'ran');
    process.env.KIWI_CHECK_TIER = 'fast';
    assert.equal(guard.tier(), 'fast');
    const before = guard.skipped.length;
    const skipped = w(process.execPath, [browserTest]);
    assert.equal(skipped.kiwiSkipped, true);
    assert.equal(skipped.status, 0);
    assert.equal(guard.takeSkip(), 'drive-browser-test.mjs');
    assert.equal(guard.takeSkip(), null, 'the flag is read once');
    assert.equal(guard.skipped.length, before + 1);
    assert.equal(w(process.execPath, [plainTest]).stdout, 'ran');
    assert.equal(calls.length, 2, 'only the full-tier browser run and the plain run reached the real spawn');
    assert.equal(guard.takeSkip(), null, 'a plain test clears the skip flag');
  } finally {
    if (prev === undefined) delete process.env.KIWI_CHECK_TIER; else process.env.KIWI_CHECK_TIER = prev;
    cpTier.spawnSync = realSpawnSync;
  }
});
ok('the fast tier is opt-in, never says "all checks passed", and never waits behind a full run', () => {
  const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
  assert.match(src, /process\.argv\.includes\('--fast'\)\) process\.env\.KIWI_CHECK_TIER = 'fast'/);
  /* The lock and the browser preflight follow what the run will launch: the
     full tier always, the fast tier never, the changed tier when it selected a
     browser suite (runsBrowsers, proven below). */
  assert.match(src, /if \(require\('\.\/check-guard'\)\.runsBrowsers\(\)\) require\('\.\/check-guard'\)\.acquireLock\(\);/);
  const tail = src.slice(src.lastIndexOf("if (failures)"));
  assert.ok(tail.indexOf("guard.tier() === 'fast'") > 0 && tail.indexOf("guard.tier() === 'fast'") < tail.indexOf('all checks passed'), 'the fast verdict comes first');
  assert.match(tail, /NOT run, so this is not the gate/);
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.test, 'node tools/check.js', 'npm test stays the full gate');
  assert.equal(pkg.scripts.check, 'node tools/check.js');
  assert.equal(pkg.scripts['check:fast'], 'node tools/check.js --fast');
  assert.equal(pkg.scripts['check:full'], 'node tools/check.js');
});

/* Browser preflight, proven without a browser: fake executables and a path that
 * does not exist, handed over the variable every browser suite reads. */
const BIN_ENV = 'KIWI_CHROMIUM_BIN';
const nowhere = path.join(dir, 'no-such-browser');
ok('browser preflight: a configured executable that does not exist fails, and says so', () => {
  cp.spawnSync = realSpawnSync;
  const r = guard.browserPreflight({ env: { [BIN_ENV]: nowhere } });
  assert.equal(r.ok, false);
  assert.equal(r.bin, nowhere, 'the configured path is the one judged, never a fallback');
  assert.match(r.reason, /does not exist/);
});
if (process.platform !== 'win32') {
  const fake = (name, body) => { const f = path.join(dir, name); writeFileSync(f, '#!/bin/sh\n' + body + '\n', { mode: 0o755 }); return f; };
  ok('browser preflight: an executable that starts and renders a page passes, whatever its exit code', () => {
    cp.spawnSync = realSpawnSync;
    const r = guard.browserPreflight({ env: { [BIN_ENV]: fake('renders', 'echo "<html><head></head><body></body></html>"; exit 2') } });
    assert.equal(r.ok, true, r.reason);
  });
  ok('browser preflight: an executable that exits without rendering fails', () => {
    cp.spawnSync = realSpawnSync;
    const r = guard.browserPreflight({ env: { [BIN_ENV]: fake('crashes', 'echo "dyld: missing library" >&2; exit 1') } });
    assert.equal(r.ok, false);
    assert.match(r.reason, /did not render a page/);
  });
  ok('browser preflight: an executable that hangs is killed at the timeout and fails', () => {
    cp.spawnSync = realSpawnSync;
    const t0 = Date.now();
    const r = guard.browserPreflight({ timeoutMs: 500, env: { [BIN_ENV]: fake('hangs', 'sleep 30') } });
    assert.ok(Date.now() - t0 < 5000, 'returned promptly');
    assert.equal(r.ok, false);
    assert.match(r.reason, /within 1s|did not render/);
  });
}
ok('check.js: the full run refuses to start without a working browser; the fast tier only warns', () => {
  const env = { ...process.env, [BIN_ENV]: nowhere, KIWI_ALLOW_PROPERTY_SKIP: '1', KIWI_CHECK_NO_LOCK: '1' };
  delete env.CHROME_BIN; delete env.KIWI_CHECK_TIER; delete env.KIWI_ALLOW_BROWSER_SKIP;
  const t0 = Date.now();
  const r = realSpawnSync(process.execPath, [path.join(ROOT, 'tools/check.js')], { env, encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' });
  assert.ok(Date.now() - t0 < 15000, 'refused before running anything');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /no working Chromium/);
  assert.match(r.stdout, /does not exist/);
  assert.match(r.stdout, /KIWI_ALLOW_BROWSER_SKIP=1/);
  const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
  const at = src.indexOf('browserPreflight()');
  const block = src.slice(at - 200, at + 900);
  assert.match(block, /runsBrowsers\(\) && process\.env\.KIWI_ALLOW_BROWSER_SKIP !== '1'/, 'only a run that launches a browser refuses');
  assert.match(block, /else if \(process\.env\.KIWI_CHECK_TIER === 'fast' \|\| process\.env\.KIWI_CHECK_TIER === 'changed'\)[\s\S]*findBrowser\(\)[\s\S]*⚠/, 'the fast and changed tiers warn');
  assert.ok(at < src.indexOf('.acquireLock();'), 'the refusal comes before the lock and every suite');
});

/* ── Changed tier ─────────────────────────────────────────────────────────
 * A throwaway git repo with a check.js naming four suites: one names the
 * changed asset, one does not, one drives a browser and only read the asset
 * (recorded map), and the stamp suite. */
{
  const g = (cwd, ...args) => { const r = realSpawnSync('git', args, { cwd, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };
  const repo = mkdtempSync(path.join(tmpdir(), 'kiwi-changed-'));
  const put = (rel, text) => { const f = path.join(repo, rel); require('node:fs').mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); };
  put('tools/check.js', "run('names-test.mjs'); run('other-test.mjs'); run('page-browser-test.mjs'); run('harness-user-test.mjs'); run('stamp-drift-test.js');\n");
  put('tools/names-test.mjs', "import x from '../assets/x.js';\n");
  put('tools/other-test.mjs', "// about assets/y.js\n");
  put('tools/page-browser-test.mjs', "import puppeteer from 'puppeteer-core';\n");
  put('tools/harness.mjs', "export const launch = () => require('puppeteer-core');\n");
  put('tools/harness-user-test.mjs', "import { launch } from './harness.mjs';\n");
  put('tools/stamp-drift-test.js', '// stamps\n');
  put('assets/x.js', 'export default 1;\n');
  put('assets/y.js', 'export default 2;\n');
  put('dashboard.html', '<script src="assets/x.js?v=1"></script>\n');
  put('lib/check-guard.js', "/* puppeteer chromium: the runner names these words */\n");
  put('tools/uses-guard-test.mjs', "const g = require('../lib/check-guard.js');\n");
  g(repo, 'init', '-q'); g(repo, 'add', '.');
  g(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'base');
  const T = (n) => path.join(repo, 'tools', n);
  const deps = { 'tools/page-browser-test.mjs': ['assets/x.js', 'dashboard.html'], 'tools/other-test.mjs': ['assets/y.js'] };
  const sel = (o) => guard.selection(Object.assign({ root: repo, script: T('check.js'), base: null, deps, browsers: false }, o));

  ok('isSlow follows a local harness import, and never counts the runner itself', () => {
    assert.equal(guard.isSlow(T('harness-user-test.mjs')), true);
    assert.equal(guard.isSlow(T('names-test.mjs')), false);
    assert.equal(guard.isSlow(T('uses-guard-test.mjs')), false, 'requiring the runner does not make a test slow');
  });
  ok('the changed tier runs the tests that name or read a changed file, and nothing else', () => {
    put('assets/x.js', 'export default 3;\n');
    const s = sel();
    assert.deepEqual(s.changed.filter((c) => c.startsWith('assets/')), ['assets/x.js']);
    assert.ok(s.picked.has(T('names-test.mjs')), 'the suite that imports it');
    assert.ok(!s.picked.has(T('other-test.mjs')), 'an unrelated suite is left out');
    assert.ok(!s.picked.has(T('page-browser-test.mjs')), 'a browser suite that only loaded it waits for the full gate');
    assert.ok(s.browserLater.includes(T('page-browser-test.mjs')), '…and is listed as such');
    assert.ok(sel({ browsers: true }).picked.has(T('page-browser-test.mjs')), '--browsers runs it now');
    put('tools/page-browser-test.mjs', "import puppeteer from 'puppeteer-core'; // assets/x.js\n");
    assert.ok(sel().picked.has(T('page-browser-test.mjs')), 'a browser suite that names the file runs');
    assert.ok(!sel({ noBrowsers: true }).picked.has(T('page-browser-test.mjs')), '…unless --no-browsers (a sandbox without Chromium)');
    g(repo, 'checkout', '-q', '--', 'tools/page-browser-test.mjs');
    g(repo, 'checkout', '-q', '--', 'assets/x.js');
  });
  ok('a change that only moves stamps selects the stamp suites, not every page suite', () => {
    put('dashboard.html', '<script src="assets/x.js?v=2"></script>\n');
    const s = sel({ browsers: true });
    assert.deepEqual(s.stampOnly, ['dashboard.html']);
    assert.ok(s.picked.has(T('stamp-drift-test.js')));
    assert.ok(!s.picked.has(T('page-browser-test.mjs')), 'the page suite that read dashboard.html is not run for a stamp');
    put('dashboard.html', '<script src="assets/x.js?v=2"></script><p>new</p>\n');
    assert.ok(sel({ browsers: true }).picked.has(T('page-browser-test.mjs')), 'a real edit to the page does select it');
    g(repo, 'checkout', '-q', '--', 'dashboard.html');
  });
  ok('a changed test runs itself, a new file is seen, and a runner change selects every plain suite', () => {
    put('tools/other-test.mjs', '// edited\n');
    put('assets/new.js', '1;\n');
    let s = sel();
    assert.ok(s.picked.has(T('other-test.mjs')));
    assert.ok(s.changed.includes('assets/new.js'), 'untracked files count as changed');
    g(repo, 'checkout', '-q', '--', 'tools/other-test.mjs');
    put('tools/check.js', "run('names-test.mjs'); run('other-test.mjs'); run('page-browser-test.mjs'); run('harness-user-test.mjs'); run('stamp-drift-test.js'); // edited\n");
    s = sel();
    assert.equal(s.all, true);
    assert.ok(s.picked.has(T('other-test.mjs')) && s.picked.has(T('names-test.mjs')));
    assert.ok(!s.picked.has(T('page-browser-test.mjs')), 'still no browser suite without --browsers');
  });
  ok('the changed tier says it is not the gate, and package.json offers it', () => {
    const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
    assert.match(src, /process\.argv\.includes\('--changed'\)\) process\.env\.KIWI_CHECK_TIER = 'changed'/);
    const tail = src.slice(src.lastIndexOf('if (failures)'));
    assert.ok(tail.indexOf("guard.tier() === 'changed'") > 0 && tail.indexOf("guard.tier() === 'changed'") < tail.indexOf('all checks passed'));
    assert.match(tail, /so this is not the gate/);
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts['check:changed'], 'node tools/check.js --changed');
  });
  ok('dep-trace records the repo files a process imports and reads, and nothing outside it', () => {
    const out = path.join(repo, 'trace.txt');
    put('tools/reader.mjs', "import fs from 'node:fs';\nimport './harness.mjs';\nfs.readFileSync(new URL('../assets/y.js', import.meta.url), 'utf8');\nfs.readFileSync('/etc/hosts', 'utf8');\n");
    const r = realSpawnSync(process.execPath, [T('reader.mjs')], { encoding: 'utf8', env: { ...process.env,
      KIWI_DEP_TRACE: out, KIWI_DEP_ROOT: repo, NODE_OPTIONS: '--require=' + path.join(ROOT, 'tools/dep-trace.cjs') } });
    assert.equal(r.status, 0, r.stderr);
    const got = readFileSync(out, 'utf8').split('\n').filter(Boolean);
    assert.ok(got.includes('assets/y.js'), 'an fs read');
    assert.ok(got.includes('tools/harness.mjs'), 'an import');
    assert.ok(!got.some((f) => f.includes('hosts') || f.startsWith('node:')), 'nothing outside the repo');
  });
  ok('in the changed tier an unselected suite is skipped with a line its section can parse', () => {
    const saved = process.env.KIWI_CHECK_TIER;
    try {
      process.env.KIWI_CHECK_TIER = 'full';
      assert.equal(guard.runsBrowsers(), true, 'the full tier always launches browsers (lock, preflight)');
      process.env.KIWI_CHECK_TIER = 'fast';
      assert.equal(guard.runsBrowsers(), false, 'the fast tier never does');
      process.env.KIWI_CHECK_TIER = 'changed';
      const named = [...guard.selection().named].find((f) => !guard.selection().picked.has(f));
      if (named) {
        guard.install({ timeoutMs: 5000, log: () => {} });   // earlier cases put the real spawnSync back
        const r = cp.spawnSync(process.execPath, [named], { encoding: 'utf8' });
        assert.equal(r.status, 0);
        assert.equal(r.kiwiSkipped, true);
        assert.match(r.stdout, /✓ .* not affected by this change/);
        assert.equal(guard.takeSkip(), path.basename(named));
      }
    } finally { if (saved === undefined) delete process.env.KIWI_CHECK_TIER; else process.env.KIWI_CHECK_TIER = saved; }
  });
}

/* ── Suite CPU ratchet ──────────────────────────────────────────────────── */
{
  const d = mkdtempSync(path.join(tmpdir(), 'kiwi-cpu-'));
  const file = path.join(d, 'suite-cpu-baseline.json');
  ok('the first measurement pins only the suites above the budget', () => {
    const r = guard.cpuRatchet({ file, update: true, times: { 'a-test.mjs': 90000, 'b-test.mjs': 2000 } });
    assert.equal(r.wrote, true);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pins, { 'a-test.mjs': 90000 });
  });
  delete process.env.KIWI_CPU_SCALE;   // the night runner sets it; these cases are the plain rule
  ok('a pinned suite fails past twice its pin; a new one fails past the budget', () => {
    let r = guard.cpuRatchet({ file, update: false, times: { 'a-test.mjs': 170000, 'c-test.mjs': guard.CPU_BUDGET_MS - 1 } });
    assert.equal(r.over.length, 0, 'within the margins');
    r = guard.cpuRatchet({ file, update: false, times: { 'a-test.mjs': 190000, 'c-test.mjs': guard.CPU_BUDGET_MS + 1 } });
    assert.deepEqual(r.over.map((o) => o.name).sort(), ['a-test.mjs', 'c-test.mjs']);
    const times = { 'a-test.mjs': 190000, 'c-test.mjs': guard.CPU_BUDGET_MS + 1 };
    assert.equal(guard.cpuRatchet({ file, update: false, times, scale: 2 }).over.length, 0, 'a machine half as fast gets twice the time');
    assert.equal(guard.cpuRatchet({ file, update: false, times, scale: 50 }).over.length, 2, 'an absurd scale is ignored, not obeyed');
  });
  ok('the update lowers a pin, drops one that fell under the budget, and never raises or adds', () => {
    guard.cpuRatchet({ file, update: true, times: { 'a-test.mjs': 50000, 'z-test.mjs': 25000 } });
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pins, { 'a-test.mjs': 50000 }, 'lowered, nothing added');
    const r = guard.cpuRatchet({ file, update: true, times: { 'a-test.mjs': 80000 } });
    assert.equal(r.wrote, false);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pins['a-test.mjs'], 50000, 'never raised');
    guard.cpuRatchet({ file, update: true, times: { 'a-test.mjs': 4000 } });
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pins, {}, 'under the budget, the pin goes');
  });
  ok('an over-budget run never rewrites the baseline', () => {
    writeFileSync(file, JSON.stringify({ pins: { 'a-test.mjs': 40000 } }));
    const r = guard.cpuRatchet({ file, update: true, times: { 'a-test.mjs': 10000, 'n-test.mjs': 99000 } });
    assert.equal(r.wrote, false);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pins['a-test.mjs'], 40000);
  });
  ok('check.js runs the ratchet before its verdict', () => {
    const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
    assert.ok(src.indexOf('guard.cpuRatchet()') > 0 && src.indexOf('guard.cpuRatchet()') < src.lastIndexOf('if (failures)'));
  });
}

{
  ok('the parallel prefetch skips tests marked network-only (they need credentials or the live site)', () => {
    const named = guard.namedTests(path.join(ROOT, 'tools/check.js')).map((f) => path.basename(f));
    for (const f of ['supabase-tenancy-test.mjs', 'seo-live-test.mjs']) {
      assert.ok(readFileSync(path.join(ROOT, 'tools', f), 'utf8').includes('kiwi:network-only'), f + ' carries the marker');
      assert.ok(!named.includes(f), f + ' is not prefetched');
    }
    assert.ok(named.includes('check-guard-test.mjs'), 'ordinary suites are still prefetched');
  });
}

{
  /* A wall-clock budget measured beside eight suites and five Chromiums reads the
     load. Marked suites stay out of the pool and run at their place, alone. */
  ok('the parallel prefetch leaves kiwi:pool-alone suites to run alone, and still runs the others', () => {
    const d = mkdtempSync(path.join(tmpdir(), 'kiwi-pool-alone-'));
    const ran = path.join(d, 'ran.log');
    const fixture = (name, marker) => { const f = path.join(d, name);
      writeFileSync(f, `${marker ? '// kiwi:pool-alone (fixture)\n' : ''}require('fs').appendFileSync(${JSON.stringify(ran)}, ${JSON.stringify(name)} + '\\n');\n`); return f; };
    fixture('timed-test.js', true); fixture('plain-test.js', false);
    const script = path.join(d, 'check.js');
    writeFileSync(script, "const t = ['timed-test.js', 'plain-test.js'];\n");
    const probe = path.join(d, 'probe.cjs');
    writeFileSync(probe, `const g = require(${JSON.stringify(path.join(ROOT, 'tools/check-guard.js'))});
g.prefetch({ script: ${JSON.stringify(script)}, log() {} });\n`);
    const env = { ...process.env, TMPDIR: d, KIWI_CHECK_JOBS: '2', KIWI_PASS_CACHE: '0', KIWI_DEP_TRACE: '0', KIWI_COVERAGE_PROBE: '0' };
    delete env.KIWI_CHECK_TIER;
    const r = require('child_process').spawnSync(process.execPath, [probe], { cwd: d, env, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = existsSync(ran) ? readFileSync(ran, 'utf8').split('\n').filter(Boolean) : [];
    assert.deepEqual(lines, ['plain-test.js'], 'only the unmarked suite ran in the pool');
    assert.equal(guard.poolAlone(path.join(d, 'timed-test.js')), true);
    assert.equal(guard.poolAlone(path.join(d, 'plain-test.js')), false);
  });
}

{
  /* Named is not run: the gate compares the files it really started with tools/. */
  const slow = path.join(dir, 'slow-ui-test.mjs');
  writeFileSync(slow, "import 'puppeteer-core';\n");
  const skips = path.join(dir, 'skip-props-test.mjs');
  const fine = path.join(dir, 'fine-props-test.mjs');
  const answers = { [skips]: '  ○ skip  fast-check unavailable (npm --prefix app ci), money properties not executed\n', [fine]: '  ✓ 12 properties\n' };
  const fake = (c, a) => ({ status: 0, stdout: answers[a[a.length - 1]] || 'ok\n', stderr: '' });
  ok('a test the run started is recorded; one the fast tier left out is not', () => {
    const before = process.env.KIWI_CHECK_TIER;
    process.env.KIWI_CHECK_TIER = 'fast';
    try {
      const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: fake });
      spy(process.execPath, [fine], { encoding: 'utf8' });
      spy(process.execPath, [slow], { encoding: 'utf8' });
    } finally { if (before === undefined) delete process.env.KIWI_CHECK_TIER; else process.env.KIWI_CHECK_TIER = before; }
    const ran = guard.ranTests();
    assert.ok(ran.has('fine-props-test.mjs'));
    assert.ok(!ran.has('slow-ui-test.mjs'), 'a suite the tier skipped did not run');
  });
  ok('a suite that skipped on a missing library is reported, a green one is not', () => {
    const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: fake });
    spy(process.execPath, [skips], { encoding: 'utf8' });
    spy(process.execPath, [fine], { encoding: 'utf8' });
    assert.deepEqual(guard.dependencySkips(), ['skip-props-test.mjs']);
  });
  ok('check.js fails the run on those skips and on KIWI_ALLOW_PROPERTY_SKIP, in every tier, before its verdict', () => {
    const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
    const verdict = src.lastIndexOf("console.log('\\n' + '─'.repeat(60));");
    assert.ok(verdict > 0);
    assert.ok(src.indexOf('guard.dependencySkips()') > 0 && src.indexOf('guard.dependencySkips()') < verdict);
    assert.ok(src.indexOf('if (MISSING_TEST_DEPS.length) fail(') > 0 && src.indexOf('if (MISSING_TEST_DEPS.length) fail(') < verdict);
    assert.ok(!/KIWI_CHECK_TIER \|\| 'full'\) === 'full' && process\.env\.KIWI_ALLOW_PROPERTY_SKIP/.test(src), 'the refusal is no longer full-tier only');
    assert.ok(src.indexOf('guard.ranTests()') > 0 && src.indexOf('guard.ranTests()') < verdict, 'the "every test file ran" check runs before the verdict');
  });
}


{
  /* Gate honesty (wave 12): a suite that failed in the pool and passed alone is a flake, and the
     named skip of typescript is red like fast-check; a missing cargo says « not run », a warning
     like the iOS vectors (a red would block every deploy from a Mac without Rust). */
  const flaky = path.join(dir, 'flaky-pool-test.mjs');
  const steady = path.join(dir, 'steady-pool-test.mjs');
  const noTs = path.join(dir, 'no-typescript-test.mjs');
  const answers2 = {
    [noTs]: '  ○ skip  typescript unavailable (npm --prefix app ci), schema floor not executed\n',
  };
  const fake2 = (c, a) => ({ status: 0, stdout: answers2[a[a.length - 1]] || 'ok\n', stderr: '' });
  ok('a suite that failed in the pool then passed alone is a flake; one that passed in the pool is not', () => {
    const key = (f) => JSON.stringify([process.execPath, [f], '']);
    guard.notePoolResults({ [key(flaky)]: { status: 1 }, [key(steady)]: { status: 0 } });
    const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: fake2 });
    spy(process.execPath, [flaky], { encoding: 'utf8' });
    spy(process.execPath, [steady], { encoding: 'utf8' });
    assert.deepEqual(guard.flakes(), ['flaky-pool-test.mjs']);
  });
  ok('a suite that fails in the pool and fails alone again is a red, not a flake', () => {
    const key = JSON.stringify([process.execPath, [quick], '']);
    guard.notePoolResults({ [key]: { status: 1 } });
    const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: () => ({ status: 1, stdout: '', stderr: '' }) });
    spy(process.execPath, [quick], { encoding: 'utf8' });
    assert.ok(!guard.flakes().includes('quick-test.mjs'));
  });
  ok('the ledger counts a suite over the last week and forgets older flakes', () => {
    const file = path.join(dir, 'flakes.jsonl');
    const day = 86400000, now = Date.now();
    writeFileSync(file, [{ at: now - 10 * day, suite: 'a-test.mjs' }, { at: now - 2 * day, suite: 'a-test.mjs' }].map((e) => JSON.stringify(e)).join('\n') + '\n');
    const counts = guard.recordFlakes({ file, now, names: ['a-test.mjs', 'b-test.mjs'] });
    assert.deepEqual(counts, { 'a-test.mjs': 2, 'b-test.mjs': 1 });
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 4, 'both flakes were appended');
  });
  ok('a flake keeps what the pool saw: its exit and the failing lines go to the ledger and the warning', () => {
    const key = (f) => JSON.stringify([process.execPath, [f], '']);
    const racy = path.join(dir, 'racy-pool-test.mjs');
    const noise = Array.from({ length: 50 }, (_, i) => `  ✓ step ${i}`).join('\n');
    guard.notePoolResults({ [key(racy)]: { status: 1, stdout: noise + '\n  ✗ a gap · Waiting failed: 30000ms exceeded\n  ✗ trace .kiwi/results/racy/x/trace.md\n', stderr: '' } });
    const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: fake2 });
    spy(process.execPath, [racy], { encoding: 'utf8' });
    assert.ok(guard.flakes().includes('racy-pool-test.mjs'));
    const ev = guard.flakeEvidence('racy-pool-test.mjs');
    assert.equal(ev.exit, 1);
    assert.match(ev.tail, /✗ trace \.kiwi\/results\/racy/);
    assert.ok(ev.tail.split('\n').length <= 30 && !ev.tail.includes('step 0'), 'only the last lines are kept');
    assert.equal(guard.firstFailure(ev.tail), '✗ a gap · Waiting failed: 30000ms exceeded');
    const file = path.join(dir, 'flakes-evidence.jsonl');
    guard.recordFlakes({ file, names: ['racy-pool-test.mjs'] });
    const entry = JSON.parse(readFileSync(file, 'utf8').trim());
    assert.equal(entry.suite, 'racy-pool-test.mjs');
    assert.equal(entry.exit, 1);
    assert.match(entry.tail, /Waiting failed/);
    /* check.js's own flake block, run against this pool's evidence. */
    const check = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
    const at = check.lastIndexOf('{', check.indexOf('const flaked = guard.flakes();'));
    let depth = 0, end = at;
    for (; end < check.length; end++) { if (check[end] === '{') depth++; else if (check[end] === '}' && --depth === 0) break; }
    const warned = [], printed = [];
    require('node:vm').runInNewContext(check.slice(at, end + 1), {
      guard: { ...guard, flakes: () => ['racy-pool-test.mjs'], recordFlakes: () => ({ 'racy-pool-test.mjs': 2 }) },
      warn: (m) => warned.push(m), console: { log: (m) => printed.push(m) }, path, require,
    });
    assert.match(warned.join('\n'), /racy-pool-test\.mjs FLAKED: .*2 time\(s\)/, 'check.js warns FLAKED with the week count');
    assert.deepEqual(printed, ['      pool exit 1: ✗ a gap · Waiting failed: 30000ms exceeded (last lines kept in the ledger)'], 'check.js prints the pool exit and the first failing line under the FLAKED warning');
  });
  ok('a skip on typescript is a dependency skip, as fast-check is', () => {
    const spy = guard.install({ timeoutMs: 30000, log: () => {}, spawnSync: fake2 });
    spy(process.execPath, [noTs], { encoding: 'utf8' });
    const skips = guard.dependencySkips();
    assert.ok(skips.includes('no-typescript-test.mjs'), skips.join());
  });
  ok('check.js reports flakes before its verdict and checks typescript at start; a cargo waiver still ends INCOMPLETE', () => {
    const src = readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8');
    const verdict = src.lastIndexOf("console.log('\\n' + '─'.repeat(60));");
    assert.ok(src.indexOf('guard.flakes()') > 0 && src.indexOf('guard.flakes()') < verdict);
    assert.ok(/\['fast-check', 'axe-core', 'puppeteer-core', 'typescript'\]/.test(src));
    const v = require(path.join(ROOT, 'tools/check-verdict.cjs'))({ env: { KIWI_ALLOW_CARGO_SKIP: '1' } });
    assert.equal(v.code, 2);
    assert.ok(/rust bridge/.test(v.line));
  });
  ok('the typescript suites print the named skip line, not a crash, when the tool is absent', () => {
    for (const f of ['schema-minimum-test.mjs', 'runtime-ddl-test.mjs']) {
      const src = readFileSync(path.join(ROOT, 'tools', f), 'utf8');
      assert.ok(/○ skip  typescript unavailable/.test(src), f);
    }
  });
  ok('without cargo the Rust bridge parity says « not run » (a gate warning), never green and never a crash', () => {
    const src = readFileSync(path.join(ROOT, 'tools/bridge-rust-parity-test.mjs'), 'utf8');
    assert.ok(/'○ bridge-rust-parity not run: cargo unavailable/.test(src));
    assert.ok(/\/\^○ \.\* not run\//.test(readFileSync(path.join(ROOT, 'tools/check.js'), 'utf8')), 'check.js turns « not run » into a warning');
  });
}

console.log(`\ncheck-guard: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
