'use strict';
/* Kiwi · check-pool.js — runs the gate's child tests side by side.
 *
 *   node tools/check-pool.js <records.jsonl> <results.json> <jobs> <browserJobs>
 *
 * check.js runs ~100 test files one after another; most of its wall time is a
 * single core busy while the others wait. check-guard.js (prefetch) records
 * every child test check.js is about to run, hands the list to this pool, then
 * replays check.js against the results: same order, same output, same verdict.
 * Only a PASS is reused. A test that failed here (load, a race with a sibling,
 * a real bug) runs again, alone, at its usual place in check.js, so a red gate
 * still means red when nothing else is running.
 *
 * Browser suites (they launch Chromium) are capped separately and start first:
 * they are the long ones, and too many browsers at once time out on their own.
 * Each test also runs with tools/dep-trace.cjs preloaded: a test that passes
 * leaves the list of repo files it touched in kiwi-test-deps.json (temp dir,
 * next to the durations), which is how `check.js --changed` knows what a change
 * can affect. KIWI_DEP_TRACE=0 turns the tracing off.
 * Zero dependencies, like check.js. */
const cp = require('child_process');
const fs = require('fs');
const { isSlow, DEFAULT_TIMEOUT_MS } = require('./check-guard');

const [recordsFile, resultsFile, jobsArg, browserArg] = process.argv.slice(2);
const jobs = Math.max(1, Number(jobsArg) || 4);
const browserJobs = Math.max(1, Math.min(jobs, Number(browserArg) || 3));
/* Once every node suite has started, their slots sit empty while the browser
 * suites queue three at a time: that tail was about 20 of a gate's 30 minutes
 * (18 Nov 2026). The cap rises to browserIdle then. Six browsers overloaded
 * this Mac only while node suites ran beside them. KIWI_CHECK_BROWSER_JOBS_IDLE
 * tunes it; set it to the browser count to keep the old flat cap. */
const browserIdle = Math.max(browserJobs, Math.min(jobs, Number(process.env.KIWI_CHECK_BROWSER_JOBS_IDLE) || browserJobs + 2));
const timeout = Number(process.env.KIWI_CHECK_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
/* The one suite that opens every dashboard page of every trade: killed at the common limit, it ran a second time alone. */
const LONG = { 'page-template-browser-test.mjs': 1500000 };

const seen = new Set();
const tasks = [];
for (const line of fs.readFileSync(recordsFile, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  let rec; try { rec = JSON.parse(line); } catch (_) { continue; }
  if (seen.has(rec.key)) continue;
  seen.add(rec.key);
  rec.slow = isSlow(rec.args[rec.args.length - 1]);
  tasks.push(rec);
}
/* Longest first: the last long test to start decides when the pool ends.
 * Durations from the previous run on this machine (a cache in the temp dir,
 * never in the repo); a test never timed counts as long when it drives a
 * browser, short otherwise. */
const os = require('os');
const path = require('path');
const TIMES = path.join(os.tmpdir(), 'kiwi-check-durations.json');
let times = {};
try { times = JSON.parse(fs.readFileSync(TIMES, 'utf8')) || {}; } catch (_) { times = {}; }
const nameOf = (t) => String(t.args[t.args.length - 1]).replace(/^.*\//, '');
const guess = (t) => (times[nameOf(t)] != null ? times[nameOf(t)] : (t.slow ? 60000 : 2000));
tasks.sort((a, b) => guess(b) - guess(a));

/* What each passing test read or imported (tools/dep-trace.cjs). */
const ROOT = path.resolve(__dirname, '..');
const TRACER = path.join(__dirname, 'dep-trace.cjs');
const DEPS = path.join(os.tmpdir(), 'kiwi-test-deps.json');
const tracing = process.env.KIWI_DEP_TRACE !== '0' && fs.existsSync(TRACER);
const traceDir = tracing ? fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-deps-')) : null;
const deps = {};
let traceN = 0;
const relOf = (f) => path.relative(ROOT, path.resolve(f)).split(path.sep).join('/');
function envFor(task) {
  if (!tracing) return { env: process.env, file: null };
  const file = path.join(traceDir, (traceN++) + '.txt');
  const req = '--require=' + (/\s/.test(TRACER) ? JSON.stringify(TRACER) : TRACER);
  return { file, env: Object.assign({}, process.env, {
    KIWI_DEP_TRACE: file, KIWI_DEP_ROOT: ROOT,
    NODE_OPTIONS: ((process.env.NODE_OPTIONS || '') + ' ' + req).trim(),
  }) };
}
/* Browser suites that carry `// coverage:` annotations run with the coverage
   probe (tools/coverage-probe.mjs): each annotation reached appends its cell to
   a ledger, kept with the result and with the cached pass. */
const PROBE = path.join(__dirname, 'coverage-probe.mjs');
const probeOn = process.env.KIWI_COVERAGE_PROBE !== '0' && fs.existsSync(PROBE);
const ledgerDir = probeOn ? fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-cells-')) : null;
let ledgerN = 0;
const annotatedMemo = new Map();
let claimFiles = null;   // test files holding a landing claim anchor (tools/landing-claims-map.json)
function annotated(file) {
  if (!claimFiles) {
    claimFiles = new Set();
    try { for (const e of Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'landing-claims-map.json'), 'utf8')).claims || {})) for (const c of e.contracts || []) claimFiles.add(c.file); } catch (_) {}
  }
  if (!annotatedMemo.has(file)) {
    let hit = claimFiles.has(relOf(file));
    try { hit = hit || (/\.mjs$/.test(file) && fs.readFileSync(file, 'utf8').includes('// coverage: surface=')); } catch (_) {}
    annotatedMemo.set(file, hit);
  }
  return annotatedMemo.get(file);
}
function withProbe(task, env) {
  const script = path.resolve(task.cwd || process.cwd(), String(task.args[task.args.length - 1]));
  if (!probeOn || !annotated(script)) return { env, ledger: null };
  const ledger = path.join(ledgerDir, (ledgerN++) + '.txt');
  return { ledger, env: Object.assign({}, env, {
    KIWI_COVERAGE_LEDGER: ledger,
    NODE_OPTIONS: ((env.NODE_OPTIONS || '') + ' --import=' + require('url').pathToFileURL(PROBE).href).trim(),
  }) };
}
function readCells(ledger) {
  if (!ledger) return undefined;
  try { return [...new Set(fs.readFileSync(ledger, 'utf8').split('\n').filter(Boolean))].sort(); } catch (_) { return []; }
}
function saveDeps() {
  if (!tracing) return;
  try { fs.rmSync(traceDir, { recursive: true, force: true }); } catch (_) {}
  if (!Object.keys(deps).length) return;
  let all = {};
  try { all = JSON.parse(fs.readFileSync(DEPS, 'utf8')) || {}; } catch (_) { all = {}; }
  Object.assign(all, deps);
  try { fs.writeFileSync(DEPS, JSON.stringify(all)); } catch (_) {}
}

const results = {};
let running = 0, runningSlow = 0, done = 0;
const lingering = [], lingerMs = Number(process.env.KIWI_CHECK_LINGER_MS) || 10000;
const t0 = Date.now();

/* Pass cache. A test that passed reads the same bytes again → it passes again.
 * After a pass we keep, in the temp dir (never the repo), a key made of the
 * content of the test file and of every repo file it read, listed or probed
 * (tools/dep-trace.cjs), plus Node, the app/ lockfile, Chromium and the KIWI_*
 * settings. A later run with the same key reuses that pass and its output
 * instead of running the test. Never reused: a pass older than 24 h (date and
 * time dependent tests still run daily), a test that calls git (it reads the
 * history, not files), a test whose trace is missing, and a run that exits 0
 * but says it did not do its job: a "○ skip" or "○ … not run" line. Why it
 * skipped (Chromium did not start under load, a missing device) is not a file
 * the tracer sees, so replaying it kept a suite green that never ran (gate of
 * 31 Oct 2026, two surface-matrix suites). KIWI_PASS_CACHE=0 runs
 * everything. Keys are content hashes, so worktrees share the cache safely. */
const crypto = require('crypto');
const CACHE = path.join(os.tmpdir(), 'kiwi-pass-cache.json');
const cacheOn = tracing && process.env.KIWI_PASS_CACHE !== '0';
const MAX_AGE_MS = 24 * 3600 * 1000;
let passCache = {};
if (cacheOn) { try { passCache = JSON.parse(fs.readFileSync(CACHE, 'utf8')) || {}; } catch (_) { passCache = {}; } }
const sha = (x) => crypto.createHash('sha1').update(x).digest('hex');
const hashMemo = new Map();
function contentHash(rel) {
  if (hashMemo.has(rel)) return hashMemo.get(rel);
  let h = '∅';
  try {
    if (rel.startsWith('dir:')) h = sha(fs.readdirSync(path.join(ROOT, rel.slice(4))).sort().join('\n'));
    else {
      const abs = path.join(ROOT, rel);
      h = fs.statSync(abs).isDirectory() ? 'd' : sha(fs.readFileSync(abs));
    }
  } catch (_) { h = '∅'; }
  hashMemo.set(rel, h);
  return h;
}
const SALT = sha(JSON.stringify([
  new Date().toDateString(), process.version, contentHash('app/package-lock.json'), contentHash('tools/dep-trace.cjs'), contentHash('tools/coverage-probe.mjs'), contentHash('tools/coverage-hooks.mjs'), contentHash('tools/landing-claims-map.json'), process.env.KIWI_CHROMIUM_BIN || '',
  Object.keys(process.env).filter((k) => /^KIWI_/.test(k) && !/^KIWI_(DEP_|CHECK_|PASS_CACHE)/.test(k)).sort().map((k) => k + '=' + process.env[k]),
]));
/* A program other than node reads files the tracer cannot see (git reads the
   history, sqlite3 or a shell read whatever they like): a test that starts one,
   directly or through a tools/ helper, is never reused. */
const FOREIGN = /(?:\b(?:spawn|execFile|spawnSync|execSync|execFileSync)|\b(?:cp|child_process|childProcess)\.exec)\(\s*(?:['"`](?!node['"`\s])[\w./-]+|[A-Za-z_$][\w$]*\s*,)/;
const NODE_ONLY = /(?:\b(?:spawn|execFile|spawnSync|execFileSync|fork)|\b(?:cp|child_process|childProcess)\.exec)\(\s*process\.execPath\b/g;
const foreignMemo = new Map();
const startsForeign = (r) => {
  if (foreignMemo.has(r)) return foreignMemo.get(r);
  let hit = false;
  try { const src = fs.readFileSync(path.join(ROOT, r), 'utf8'); hit = /child_process/.test(src) && FOREIGN.test(src.replace(NODE_ONLY, '')); } catch (_) {}
  foreignMemo.set(r, hit);
  return hit;
};
/* A suite can say so itself: a line `// kiwi-cache: never <why>` in its first
   60 lines declares an input nothing traces (a clock, a device, a machine
   setting, the network), and its pass is never replayed. Anything the tracer
   saw outside the repo (`#blind` lines in dep-trace.cjs) counts the same. */
const DECLARED = /^\s*(?:\/\/|\/\*|\*|#)\s*kiwi-cache:\s*never\b/m;
const declaredMemo = new Map();
const declaresUncacheable = (r) => {
  if (declaredMemo.has(r)) return declaredMemo.get(r);
  let hit = false;
  try { hit = DECLARED.test(fs.readFileSync(path.join(ROOT, r), 'utf8').split('\n').slice(0, 60).join('\n')); } catch (_) {}
  declaredMemo.set(r, hit);
  return hit;
};
/* A suite that starts a program the tracer cannot follow (git, sqlite3, a shell) may
   instead DECLARE what it depends on: a line `// kiwi-cache: inputs <item> ...` in its
   first 60 lines, where an item is a repo file (`data/x.db`), a folder listing
   (`dir:data`) or an environment variable (`env:NAME`). The declared items go into
   the pass key (file content, listing, variable value), so changing one runs the
   suite again. The declaration is validated every time: an item must stay inside
   the repo, and a file or folder must exist; an invalid declaration refuses reuse
   and says so, it never falls back to trusting the trace. `never` outranks
   `inputs`, and a read outside the repo that the tracer saw (blind) is not
   something a list can cover: that pass is still never replayed. */
const INPUTS = /^\s*(?:\/\/|\/\*|\*|#)\s*kiwi-cache:\s*inputs\b([^\n]*)/m;
const inputsMemo = new Map();
function declaredInputs(rel) {
  if (inputsMemo.has(rel)) return inputsMemo.get(rel);
  let out = null;
  try {
    const m = INPUTS.exec(fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n').slice(0, 60).join('\n'));
    if (m) {
      const items = m[1].replace(/\*\/\s*$/, '').trim().split(/\s+/).filter(Boolean);
      const bad = [];
      for (const item of items) {
        if (item.startsWith('env:')) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.slice(4))) bad.push(item); continue; }
        const target = item.startsWith('dir:') ? item.slice(4) : item;
        const abs = path.resolve(ROOT, target);
        if (!target || path.isAbsolute(target) || abs === ROOT || !abs.startsWith(ROOT + path.sep)) { bad.push(item); continue; }
        let st = null;
        try { st = fs.statSync(abs); } catch (_) { st = null; }
        if (!st || (item.startsWith('dir:') ? !st.isDirectory() : !st.isFile())) bad.push(item);
      }
      out = { items, bad };
      if (!items.length || bad.length) console.error(`kiwi-cache: ${rel} declares ${items.length ? 'invalid inputs (' + bad.join(', ') + ')' : 'no inputs'}; its pass will not be reused`);
    }
  } catch (_) { out = null; }
  inputsMemo.set(rel, out);
  return out;
}
const declaredOk = (rel) => { const d = declaredInputs(rel); return !!(d && d.items.length && !d.bad.length); };
const inputsKey = (rel) => {
  const d = declaredInputs(rel);
  return d && declaredOk(rel) ? d.items.map((i) => i + '=' + (i.startsWith('env:') ? String(process.env[i.slice(4)] ?? '∅') : contentHash(i))).join('\n') : '';
};
const callsGit = (rels) => rels.some((r, i) => /\.(m?js|cjs)$/.test(r) && (i === 0 || r.startsWith("tools/")) && startsForeign(r));
function passKey(task, own, list) {
  return sha([SALT, JSON.stringify(task.args.map((a) => String(a).startsWith(ROOT) ? relOf(a) : String(a))),
    own + ':' + contentHash(own), inputsKey(own), ...list.map((r) => r + ':' + contentHash(r))].join('\n'));
}
/* Same words check.js warns on (`○ skip`, `○ … not run`), plus the French
   "sauté" some suites print; any of them on a line starting with ○. */
const SKIPPED = /^[ \t]*○[^\n]*(?:\bskip(?:ped)?\b|\bnot run\b|\bunavailable\b|\bsauté)/im;
const saysSkipped = (stdout, stderr) => SKIPPED.test(String(stdout || '')) || SKIPPED.test(String(stderr || ''));
let reused = 0;
if (cacheOn) {
  for (let i = tasks.length - 1; i >= 0; i--) {
    const task = tasks[i], own = relOf(task.args[task.args.length - 1]), hit = passCache[own];
    if (!hit || Date.now() - hit.at > MAX_AGE_MS || !Array.isArray(hit.deps)) continue;
    if (saysSkipped(hit.stdout, hit.stderr)) { delete passCache[own]; continue; }   // stored before this rule
    if (passKey(task, own, hit.deps) !== hit.key) continue;
    results[task.key] = { status: 0, signal: null, stdout: hit.stdout || '', stderr: hit.stderr || '', cpuMs: null, wallMs: 0, cached: true, cells: hit.cells };
    tasks.splice(i, 1); reused++;
  }
}
function remember(task, own, list, stdout, stderr, cells, blind) {
  if (!cacheOn) return;
  const all = [own, ...list];
  if ((callsGit(all) && !declaredOk(own)) || (declaredInputs(own) && !declaredOk(own)) || blind || declaresUncacheable(own) || stdout.length + stderr.length > 512 * 1024 || saysSkipped(stdout, stderr)) { delete passCache[own]; return; }
  passCache[own] = { key: passKey(task, own, list), deps: list, at: Date.now(), stdout, stderr, cells };
}
function savePassCache() {
  if (!cacheOn) return;
  try { fs.writeFileSync(CACHE, JSON.stringify(passCache)); } catch (_) {}
}

function next() {
  if (!tasks.length) return null;
  const cap = (tasks.some((t) => !t.slow) || running - runningSlow > 1) ? browserJobs : browserIdle;
  const i = tasks.findIndex((t) => !t.slow || runningSlow < cap);
  return i < 0 ? null : tasks.splice(i, 1)[0];
}

function start(task) {
  running++; if (task.slow) runningSlow++;
  const trace = envFor(task);
  const probe = withProbe(task, trace.env);
  const child = cp.spawn(process.execPath, task.args, { cwd: task.cwd || undefined, env: probe.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', lastOut = Date.now();
  child.stdout.on('data', (d) => { stdout += d; lastOut = Date.now(); });
  child.stderr.on('data', (d) => { stderr += d; lastOut = Date.now(); });
  const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, Math.max(timeout, LONG[path.basename(nameOf(task))] || 0));
  const began = Date.now();
  child.on('close', (status, signal) => {
    clearTimeout(timer);
    const cells = readCells(probe.ledger);
    if (status === 0) times[nameOf(task)] = Date.now() - began;
    let cpuMs = null;
    if (trace.file) {
      try {
        const own = relOf(task.args[task.args.length - 1]);
        const lines = fs.readFileSync(trace.file, 'utf8').split('\n').filter(Boolean);
        cpuMs = lines.filter((l) => l.startsWith('#cpu ')).reduce((n, l) => n + (Number(l.slice(5)) || 0), 0);
        if (status === 0) {
          const list = new Set(lines.filter((l) => !l.startsWith('#')));
          list.delete(own);
          deps[own] = [...list].sort();
          remember(task, own, deps[own], stdout, stderr, cells, lines.some((l) => l.startsWith('#blind ')));
        }
      } catch (_) {}
    }
    running--; if (task.slow) runningSlow--;
    done++;
    /* A pass that kept its process alive long after its last word is waiting on
       a timer nobody needs (hotel-cloud-save held 230 s on a retry ladder). */
    if (status === 0 && Date.now() - lastOut > lingerMs) lingering.push([nameOf(task), Date.now() - lastOut]);
    results[task.key] = { status, signal, stdout, stderr, cpuMs, wallMs: Date.now() - began, cells };
    if (status !== 0) {
      if (cacheOn) delete passCache[relOf(task.args[task.args.length - 1])];
      const name = String(task.args[task.args.length - 1]).replace(/^.*\//, '');
      console.log(`  … ${name} did not pass in parallel (exit ${status === null ? signal : status}), it will run again alone`);
    }
    pump();
  });
}

function pump() {
  while (running < jobs) {
    const task = next();
    if (!task) break;
    start(task);
  }
  if (!running && !tasks.length) {
    fs.writeFileSync(resultsFile, JSON.stringify(results));
    try { fs.writeFileSync(TIMES, JSON.stringify(times)); } catch (_) {}
    saveDeps();
    savePassCache();
    if (ledgerDir) { try { fs.rmSync(ledgerDir, { recursive: true, force: true }); } catch (_) {} }
    if (reused) console.log(`  ✓ ${reused} test files reused from the pass cache (same inputs as their last pass, under 24 h; KIWI_PASS_CACHE=0 runs them)`);
    lingering.sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([name, ms]) => console.log(`  ⚠ ${name} stayed open ${Math.round(ms / 1000)} s after its last output: a timer or handle keeps Node alive (unref it)`));
    console.log(`  ✓ ${done} test files run in parallel in ${Math.round((Date.now() - t0) / 1000)}s (${jobs} at a time, ${browserJobs} browsers)`);
  }
}

console.log(`  … running ${tasks.length} test files in parallel (${jobs} at a time, ${browserJobs} browsers, ${browserIdle} once node suites are done)`);
pump();
