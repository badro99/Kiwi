#!/usr/bin/env node
/* App iPhone · une feuille native ouverte n'expire pas sous les yeux de la
 * personne (r22 app#A2, « do what's best », 6 décembre).
 *
 * nativeSheet (app/src/native-runtime.js) fermait toute feuille au bout de
 * 60 s, même pendant que la personne lisait « Se déconnecter ? » ou l'offre
 * Face ID. Maintenant l'hôte (KiwiNativeShell.swift, caps sheet:2) dit quand
 * la feuille est à l'écran, et l'attente n'a plus de limite : seule la
 * réponse de la personne (un toucher, un glissement qui répond « dismiss »)
 * ou le départ de la page la libère. Le délai reste pour ce que personne ne
 * voit : un hôte sheet:2 qui n'a rien confirmé en 8 s n'a rien montré, un
 * hôte plus ancien garde ses 60 s. On fait tourner le vrai runtime avec des
 * minuteries comptées, et on lit l'hôte Swift pour l'autre moitié du contrat. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
const tick = () => new Promise((r) => setImmediate(r));
console.log('■ App · une feuille native lue n’expire pas (tools/native-sheet-hold-test.mjs)');

function runtime(caps) {
  const timers = []; let seq = 0;
  const sent = [], listeners = new Map();
  const window = { Capacitor: { isNativePlatform: () => true, Plugins: {} }, addEventListener: (n, f) => listeners.set(n, f), removeEventListener: (n) => listeners.delete(n),
    webkit: { messageHandlers: { kiwiShell: { postMessage: (m) => sent.push(m) } } } };
  if (caps) window.__kiwiHostCaps = caps;
  const document = { documentElement: { classList: { add() {} }, getAttribute: () => null }, querySelector() {}, addEventListener() {} };
  vm.runInNewContext(fs.readFileSync('app/src/native-runtime.js', 'utf8'), {
    window, document, performance: { now: () => 0 },
    setTimeout: (fn, ms) => { timers.push({ id: ++seq, fn, ms, live: true }); return seq; },
    clearTimeout: (id) => { const t = timers.find((x) => x.id === id); if (t) t.live = false; },
  });
  const live = () => timers.filter((t) => t.live);
  /* The host, as KiwiNativeShell.swift calls the page: after present(). */
  const shown = (id) => window.KiwiNativeSheetShown && window.KiwiNativeSheetShown(id);
  /* Everything that could still fire, in order: an hour of the person reading. */
  const runAll = async () => { for (let i = 0; i < 10 && live().length; i++) { const t = live()[0]; t.live = false; t.fn(); await tick(); } };
  return { window, sent, listeners, live, shown, runAll, api: window.__kiwiNativeRuntime };
}

/* 1 · a sheet the person is reading */
{
  const h = runtime({ sheet: 2, push: 1, scan: 1 });
  let answer; const wait = h.api.nativeSheet({ title: 'Se déconnecter ?', actions: [{ id: 'sign-out', label: 'Se déconnecter' }] }).then((v) => { answer = v; });
  const id = h.sent.at(-1).sheet.id;
  h.shown(id);
  ok(h.live().length === 0, 'once the host says the sheet is up, no deadline is left running', h.live().map((t) => t.ms));
  await h.runAll(); await tick();
  ok(answer === undefined && !h.sent.some((m) => m.sheetDismiss), 'the sheet is never closed under the person and the question stays open', h.sent.slice(1));
  h.window.KiwiNativeSheetResult({ id, action: 'sign-out' }); await wait;
  ok(answer === 'sign-out', 'the answer, however late, is the one the flow gets');
  ok(!h.listeners.has('pagehide'), 'and nothing is left listening');
}
/* 2 · leaving the page still releases it */
{
  const h = runtime({ sheet: 2 });
  let answer; const wait = h.api.nativeSheet({}).then((v) => { answer = v; });
  h.shown(h.sent.at(-1).sheet.id);
  h.listeners.get('pagehide')(); await wait;
  ok(answer === 'dismiss', 'a page that goes away releases the wait as a dismissal');
}
/* 3 · a sheet:2 host that never put it up */
{
  const h = runtime({ sheet: 2 });
  let answer; const wait = h.api.nativeSheet({}).then((v) => { answer = v; });
  const id = h.sent.at(-1).sheet.id;
  ok(h.live().length === 1 && h.live()[0].ms === 8000, 'a sheet not yet confirmed waits 8 s for the host', h.live().map((t) => t.ms));
  await h.runAll(); await wait;
  ok(h.sent.some((m) => m.sheetDismiss === id) && answer === 'dismiss', 'unconfirmed, the host is told to close it and the flow is released');
}
/* 4 · an older host keeps its 60 s */
{
  const h = runtime({ sheet: 1 });
  h.api.nativeSheet({});
  ok(h.live().length === 1 && h.live()[0].ms === 60000, 'a host that cannot confirm keeps the 60 s expiry');
}
/* 5 · the host half */
{
  const swift = fs.readFileSync('app/ios/App/App/KiwiNativeShell.swift', 'utf8');
  const scene = fs.readFileSync('app/ios/App/App/SceneDelegate.swift', 'utf8');
  const present = swift.slice(swift.indexOf('private func presentNativeSheet'), swift.indexOf('private func dismissNativeSheet'));
  ok(/__kiwiHostCaps=Object\.freeze\(\{sheet:2[,}]/.test(scene), 'the host announces sheet:2 before any page script runs');
  ok(/presenter\.present\(controller, animated: true\)[\s\S]{0,300}KiwiNativeSheetShown/.test(present), 'it confirms right after presenting the sheet');
  ok(/else \{\s*if let id = \(raw as\? \[String: Any\]\)\?\["id"\] as\? String \{ answerSheet\(id, "dismiss"\) \}/.test(present)
    && /guard let presenter = self\.model\.bridge else \{ self\.answerSheet\(spec\.id, "dismiss"\); return \}/.test(present),
    'a sheet it cannot show is answered at once, not left to a deadline');
}
console.log(`✓ native-sheet-hold · ${checks} checks`);
