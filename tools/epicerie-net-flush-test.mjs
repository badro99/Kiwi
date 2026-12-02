#!/usr/bin/env node
/* epicerie-net-flush-test · « envoyer maintenant » from the grocery till's
 * network pill (scorecard 417).
 *
 * Before: on a real till a tap on the pill only re-read the state; sales
 * waiting to be sent waited for the next automatic retry. Now the tap says
 * what is true (KiwiVerticalNet.say) and, when the till is online with sales
 * waiting and nothing blocked, asks the sale queue to send now
 * (KiwiVerticalNet.flush → KiwiLive.flush(true), the same call the close and
 * the pairing make). The queue keeps its own guards: one sender at a time, the
 * auth back-off, nothing sent offline.
 *
 * Runs the real vertical-state.js network block in a sandbox. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const src = fs.readFileSync('assets/vertical-state.js', 'utf8');
const boot = (live) => {
  const window = { addEventListener() {}, ...(live ? { KiwiLive: live } : {}) };
  vm.runInNewContext(src, { window, navigator: { onLine: true }, console, Promise, Date, setTimeout, clearTimeout });
  return window.KiwiVerticalNet;
};

{
  const calls = [];
  const N = boot({ flush: (force) => { calls.push(force); return Promise.resolve({ pending: 0 }); }, queueStatus: () => ({ pending: 2 }) });
  ok(typeof N.flush === 'function', 'KiwiVerticalNet.flush exists');
  await N.flush();
  ok(calls.length === 1 && calls[0] === true, 'it asks the sale queue to send now (flush(true))');
}
{
  const N = boot(null);
  ok(await N.flush().then(() => true, () => false), 'no live link loaded: resolves quietly');
  const T = boot({ flush: () => { throw new Error('boom'); }, queueStatus: () => ({}) });
  ok(await T.flush().then(() => true, () => false), 'a throwing queue never breaks the tap');
}

const ep = fs.readFileSync('assets/pos-epicerie.js', 'utf8');
const toggle = (ep.match(/function toggleOffline\(\) \{[\s\S]*?\n  \}\n/) || [''])[0];
ok(/if \(pvReal\(\)\) \{/.test(toggle), 'the real branch of the pill tap');
ok(/state\.queued && !state\.offline && !state\.syncBlocked/.test(toggle) && /N\.flush\(\)/.test(toggle), 'sends now only when online, with sales waiting and nothing blocked');
ok(/N\.say\(/.test(toggle), 'and says what is true at that moment');
ok(!/window\.KiwiLive/.test(ep), 'the grocery till still never touches KiwiLive itself (coupling)');

console.log('✓ épicerie net flush: ' + checks + ' checks');
