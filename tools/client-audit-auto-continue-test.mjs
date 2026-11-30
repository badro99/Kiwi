#!/usr/bin/env node
/* Clients › fiche › « Journal (fichier) » (assets/clients-directory.js
 * downloadAudit, assets/clients-audit.js exportAudit).
 *
 * Un journal plus long que la borne (10 000 événements) partait en un seul
 * fichier partiel, puis un toast demandait de relancer l'export pour la suite,
 * autant de fois qu'il y avait de parties (note Fable du 30 nov. 2026, 6,5/10).
 * Tenu ici, sur les deux vraies fonctions et un faux serveur qui suit le
 * curseur :
 *   - l'export enchaîne seul les parties tant que la fenêtre est ouverte :
 *     trois fichiers (le premier sous son nom habituel, puis -part2, -part3), aucun événement perdu ni doublé, un seul
 *     message à la fin qui dit combien de fichiers ;
 *   - la fenêtre dit sur quelle partie elle travaille ;
 *   - un journal court reste un seul fichier sans numéro, comme avant ;
 *   - annulé pendant la partie 2, il garde sa place : le clic suivant reprend
 *     à la partie 2, au même curseur, et le message dit de relancer ;
 *   - une panne pendant la partie 2 fait de même. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import split from './split-functions.cjs';
import { exportAudit } from '../assets/clients-audit.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const source = split.declaration(fs.readFileSync('assets/clients-directory.js', 'utf8'), 'downloadAudit')
  .replace(/import\('\.\/clients-audit.js\?v=\d+'\)/g, 'Promise.resolve(auditModule)');
const T = {
  audit: 'Journal', auditError: 'error', auditLimit: 'limit', auditCancel: 'cancel', auditProgress: 'progress',
  auditPartial: 'stopped after {n}', auditPart: 'Partie {n}', auditDone: 'done in {n}',
};

/* One client book whose journal holds `total` events, newest first, 100 a
 * page; `auditBefore` is the cursor. `onPage(i)` can cancel or fail page i
 * (counted across clicks). The same `downloadAudit` (and its resume memory)
 * serves every click, as on the dashboard. */
function book(total) {
  const st = { files: [], notices: [], statuses: [], cursors: [], page: 0, onPage: () => {} };
  let lastBlob = null, cancel = null;
  st.fetch = async (url) => {
    const before = Number(new URL(url, 'http://x').searchParams.get('auditBefore') || total);
    st.cursors.push(before);
    const r = st.onPage(++st.page);
    if (r === 'fail') return { ok: false, status: 503, json: async () => ({}) };
    if (r === 'cancel') cancel();
    const from = Math.max(0, before - 100), events = [];
    for (let i = before; i > from; i--) events.push({ id: 'e' + i });
    return { ok: true, status: 200, json: async () => ({ events, next: from > 0 ? String(from) : null }) };
  };
  const status = { set textContent(v) { st.statuses.push(v); } };
  const Kiwi = {
    modal: () => {
      const button = {}, m = { el: { isConnected: true, querySelector: (s) => (s === 'button' ? button : status) }, close() { m.el.isConnected = false; } };
      cancel = () => button.onclick();
      return m;
    },
    toast: (s) => st.notices.push(s),
  };
  const ctx = vm.createContext({
    auditModule: { exportAudit }, Kiwi, KiwiClients: { bookId: () => 'book' }, window: { Kiwi }, AbortController,
    // exportAudit builds the Blob in its own realm; keep it and read it after.
    URL: { createObjectURL: (blob) => { lastBlob = blob; return 'blob:x'; }, revokeObjectURL() {} },
    document: { createElement: () => { const a = { click() { st.files.push({ name: a.download, blob: lastBlob }); } }; return a; } },
    encodeURIComponent, esc: String, setTimeout() {},
  });
  vm.runInContext(source, ctx);
  st.click = async () => {
    const saved = globalThis.fetch;
    globalThis.fetch = st.fetch;   // exportAudit reads the global fetch (deadlineFetch)
    try { await ctx.downloadAudit({ id: 'one' }, T); } finally { globalThis.fetch = saved; }
    for (const f of st.files) if (!f.body) f.body = JSON.parse(await f.blob.text());
  };
  return st;
}
const ids = (files) => files.flatMap((f) => f.body.events.map((e) => e.id));

// 1. 25 000 events: one click, three numbered files, nothing lost or doubled.
let b = book(25000);
await b.click();
ok(b.files.length === 3, `one click exports every part (got ${b.files.length} files)`);
ok(b.files.map((f) => f.name).join() === 'client-audit-one.json,client-audit-one-part2.json,client-audit-one-part3.json', 'the first file keeps its usual name, the next ones are part2, part3');
const all = ids(b.files);
ok(all.length === 25000 && new Set(all).size === 25000, 'every event once, none lost, none doubled');
ok(all[0] === 'e25000' && all.at(-1) === 'e1', 'newest first, down to the oldest');
ok(b.files[0].body.partial === true && b.files[2].body.partial !== true, 'each file still says whether it is a part');
ok(b.notices.length === 1 && b.notices[0] === 'done in 3', 'one message at the end, with the number of files');
ok(b.statuses.some((s) => /^Partie 2 · progress: \d+/.test(s)) && b.statuses.some((s) => /^Partie 3/.test(s)), 'the window says which part it is on');
ok(!b.statuses.some((s) => /^Partie 1/.test(s)), 'part 1 is not announced as a part before there is a second');

// 2. A short journal: one unnumbered file, no message, as before.
b = book(250);
await b.click();
ok(b.files.length === 1 && b.files[0].name === 'client-audit-one.json', 'a short journal is one unnumbered file');
ok(b.files[0].body.partial !== true && ids(b.files).length === 250, 'with all its events');
ok(b.notices.length === 0, 'and no message');

// 3. Cancelled during part 2: the next click resumes at part 2, same cursor.
b = book(25000);
b.onPage = (i) => (i === 105 ? 'cancel' : undefined);   // part 1 is pages 1-101
await b.click();
ok(b.files.length === 1, 'cancelled during part 2: only part 1 was saved');
ok(b.notices.at(-1) === 'stopped after 1', 'the message says how many files were saved and to export again');
const resumeAt = b.cursors[100];   // the page that did not fit in part 1
b.onPage = () => {};
const before = b.cursors.length;
await b.click();
ok(b.cursors[before] === resumeAt, 'the next click resumes at the cursor where part 2 started');
ok(b.files.length === 3 && b.files[1].name.endsWith('part2.json'), 'and goes on with part2 and part3');
const resumed = ids(b.files);
ok(resumed.length === 25000 && new Set(resumed).size === 25000, 'nothing lost or doubled across the two clicks');
ok(b.notices.at(-1) === 'done in 3', 'the end says three files');

// 4. A failure during part 2 keeps the place the same way.
b = book(25000);
b.onPage = (i) => (i === 110 ? 'fail' : undefined);
await b.click();
ok(b.files.length === 1 && /stopped after 1/.test(b.notices.join('|')), 'a failure in part 2 keeps part 1 and says to export again');
b.onPage = () => {};
await b.click();
ok(b.files.length === 3 && new Set(ids(b.files)).size === 25000, 'the next click finishes the export');

console.log(`✓ client-audit-auto-continue · ${checks} checks`);
