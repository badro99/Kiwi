#!/usr/bin/env node
/* A late answer never undoes what was typed since (Browse, 20 Dec 2026).
 *
 * On a slow connection the dashboard sends the menu again while an earlier
 * send is still waiting. The earlier one is then refused (stale-menu), and it
 * used to be merged as if its OLD copy were this device's latest work: every
 * description typed after it looked deleted, and was deleted on the server.
 *
 * Real assets/menu-catalog/state.js, with a server that answers when told to. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = process.env.MENU_STATE_SRC || 'assets/menu-catalog/state.js';
const exposed = fs.readFileSync(file, 'utf8').replace('    return { store, catById,', '    return { pull, publish, store, catById,');
const clone = (v) => JSON.parse(JSON.stringify(v));
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const dish = (id, desc = '') => ({ id, name: id.toUpperCase(), price: 10, desc });

async function world() {
  const disk = new Map(), waiting = [];
  const server = { ts: 100, menu: { cats: [], items: [dish('a'), dish('b'), dish('c')] } };
  let menu = clone(server.menu);
  const window = {
    KiwiStore: { define: () => ({ get: () => menu, set: (d) => { menu = d; } }) },
    KiwiEnv: { isReal: () => true }, KiwiConfig: { storeSlug: () => 'shop', type: 'restaurant' },
    KiwiVenue: { isCustom: () => true, getVenueData: () => ({ id: 'v1', type: 'restaurant' }), getCurrentVenueData: () => ({ id: 'v1', type: 'restaurant' }) },
    Kiwi: { toast() {} }, addEventListener() {},
  };
  const document = { documentElement: { getAttribute: () => 'fr' }, body: { appendChild() {}, classList: { contains: () => false } },
    getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, remove() {} }) };
  /* The server's rule (functions/api/menu.js): the revision must match. */
  const decide = (body) => {
    if (body.expectedUpdatedTs !== server.ts) return { ok: false, status: 409, json: async () => clone({ error: 'stale-menu', data: server.menu, updatedTs: server.ts }) };
    server.ts += 1; server.menu = clone(body.data);
    const ts = server.ts;
    return { ok: true, status: 200, json: async () => ({ ok: true, updatedTs: ts }) };
  };
  const fetch = (url, options) => {
    if (!options || options.method !== 'POST') return Promise.resolve({ ok: true, json: async () => clone({ merchant: 'shop', updatedTs: server.ts, menu: server.menu }) });
    const body = JSON.parse(options.body);
    return new Promise((resolve) => waiting.push({ body, arrive() { this.reply = decide(body); return this; }, answer() { if (!this.reply) this.arrive(); resolve(this.reply); } }));
  };
  vm.runInContext(exposed, vm.createContext({ window, document, console, fetch, setTimeout: () => 1, clearTimeout() {},
    localStorage: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) } }));
  const api = window.KiwiMenuCatalogParts.state({ rules: { healSeq: (d) => d, slug: (s) => s }, tr: (c) => c.en, STATION_COLORS: [], createFormulas: () => ({}) });
  await api.pull();
  const write = (id, desc) => { menu = clone(menu); menu.items.find((i) => i.id === id).desc = desc; };
  const drain = async () => { for (let n = 0; waiting.length && n < 20; n++) { waiting.shift().answer(); await settle(); } };
  const descs = (m) => m.items.map((i) => i.desc).join('|');
  return { api, server, waiting, write, drain, send: () => api.publish('v1'), here: () => descs(menu), there: () => descs(server.menu),
    elsewhere(id, desc) { server.menu.items.find((i) => i.id === id).desc = desc; server.ts += 1; } };
}

// 1. The second send reaches the server first; the first is refused afterwards.
{
  const w = await world();
  w.write('a', 'one'); w.send();
  w.write('b', 'two'); w.write('c', 'three'); w.send();
  const [first, second] = w.waiting.splice(0);
  second.answer(); await settle();
  assert.equal(w.there(), 'one|two|three');
  first.answer(); await settle(); await w.drain();
  assert.equal(w.here(), 'one|two|three', 'the screen keeps what was typed after the first send');
  assert.equal(w.there(), 'one|two|three', 'the server keeps it too');
}
// 2. Typing goes on while a refused send is still waiting for its answer.
{
  const w = await world();
  w.elsewhere('c', 'other device');
  w.write('a', 'one'); w.send();
  w.waiting[0].arrive(); w.write('b', 'typed meanwhile');
  await w.drain();
  assert.equal(w.here(), 'one|typed meanwhile|other device');
  assert.equal(w.there(), 'one|typed meanwhile|other device');
}
// 3. An old "saved" answer, heard last, does not move this device back in time.
{
  const w = await world();
  w.write('a', 'one'); w.send();
  const old = w.waiting.shift().arrive();
  w.write('a', 'one, corrected'); w.send(); await w.drain();
  old.answer(); await settle();
  w.write('a', 'one, corrected twice'); w.send(); await w.drain();
  assert.equal(w.here(), 'one, corrected twice||');
  assert.equal(w.there(), 'one, corrected twice||');
}
// 4. An old refusal, heard last, does not bring an older server copy back.
{
  const w = await world();
  w.elsewhere('c', 'other device');
  w.write('a', 'one'); w.send();
  const old = w.waiting.shift().arrive();
  w.write('b', 'two'); w.send(); await w.drain();
  w.write('b', ''); w.send(); await w.drain();
  old.answer(); await settle(); await w.drain();
  assert.equal(w.here(), 'one||other device');
  assert.equal(w.there(), 'one||other device');
}
console.log('✓ menu : une réponse en retard n’efface jamais ce qui a été écrit depuis (4 cas)');
