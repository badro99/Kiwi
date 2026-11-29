#!/usr/bin/env node
/* A supplier PDF the server cannot read falls back to manual entry. The
 * fallback (the catch) passed `intakeDocId`, declared inside the try: it threw
 * « intakeDocId is not defined » and the manual entry never opened
 * (client_errors, 20 to 27 Nov 2026, Art de Table by Amira among them).
 *
 * The real `if (isPdf) { … }` block of assets/stock/intake.js runs here, its
 * free names (the intake helpers, the stage, the toast) given by a scope. */
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../assets/stock/intake.js', import.meta.url), 'utf8');
let passed = 0, failed = 0;
const check = (ok, what) => { if (ok) { passed++; console.log('  ✓ ' + what); } else { failed++; console.error('FAIL ' + what); } };

/* The block, by brace count from its `if (isPdf) {` to the matching `}`. */
const at = src.indexOf('if (isPdf) {');
let end = src.indexOf('{', at);
for (let depth = 0; end < src.length; end++) {
  if (src[end] === '{') depth++;
  if (src[end] === '}' && --depth === 0) break;
}
const block = src.slice(at, end + 1);
// Non-strict on purpose: `with` hands the block its closure names.
const runBlock = new Function('scope', 'return (async () => { with (scope) { ' + block + ' } })();');

function scope({ text, ok = false, archived = '' }) {
  const seen = { renders: [], toasts: [], wired: 0 };
  const stage = { innerHTML: '' };
  return { seen, stage, scope: {
    isPdf: true, file: { type: 'application/pdf', name: 'facture.pdf', arrayBuffer: async () => new Uint8Array(64).buffer },
    stage, t: (k) => k,
    extractPdfText: async () => { if (text == null) throw new Error('pdf-unreadable'); return text; },
    loadPdfJs: async () => ({}), readPhoto: async () => { throw new Error('not this path'); },
    S: { stockPhoto: {}, stockState: { stIntakeRequest: async () => ({ ok, status: ok ? 200 : 503, json: async () => ({ ok: false, reason: 'unparsed' }) }) } },
    stIntakeEnabled: () => !!archived, stIntakeIdHint: () => false, stIntakeMrzZone: () => false,
    stRenderIntakeStop: () => 'stop', wireIntakeStop: () => {}, stSha256Hex: async () => 'f'.repeat(64),
    stIntakeCommit: async () => ({ status: 200, data: { docId: archived } }), stIntakeUpload: async () => true,
    stIntakeMerchant: () => 'amira-cafe',
    window: { Kiwi: { toast: (m) => seen.toasts.push(m) } },
    renderRealReceiptReview: (args) => { seen.renders.push(args); return 'manual-entry'; },
    wireScanReview: () => { seen.wired++; },
  } };
}

{
  const run = scope({ text: null });
  let error = null;
  await runBlock(run.scope).catch((e) => { error = e; });
  check(!error, 'an unreadable PDF does not throw: ' + (error && error.message));
  check(run.stage.innerHTML === 'manual-entry' && run.seen.wired === 1, 'it opens the manual entry');
  check(run.seen.renders.length === 1 && run.seen.renders[0].supplier === null && run.seen.renders[0].intakeDocId === '', 'with no document attached');
  check(run.seen.toasts.includes('mScanFailFallback'), 'and says why');
}
{
  /* Archived, then the reading service fails: the manual entry keeps the document. */
  const run = scope({ text: 'FACTURE 2026-117 · Tomates 12 kg', ok: false, archived: 'doc-7f3a' });
  let error = null;
  await runBlock(run.scope).catch((e) => { error = e; });
  check(!error && run.stage.innerHTML === 'manual-entry', 'an archived PDF the service cannot read still opens the manual entry');
  check(run.seen.renders.length === 1 && run.seen.renders[0].intakeDocId === 'doc-7f3a', 'and the manual entry keeps the archived document id');
}

console.log(`stock intake pdf fallback: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
