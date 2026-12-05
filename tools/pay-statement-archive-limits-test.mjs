#!/usr/bin/env node
/* Relevés de paie · le client d'archive (assets/planning/pay-statement-archive.js)
 * ne présente jamais une donnée manquante comme complète (rating 22 :
 * planning#A0, planning#B0, planning#B1, planning#B2).
 *   1. un historique plus long que la limite de pages revient « incomplete »,
 *      avec le curseur du serveur, au lieu d'un nextCursor: null ;
 *   2. une base qui répond « db » n'est pas une commission nulle : la lecture
 *      lève, et rien n'est émis (l'écran dit « commissions illisibles ») ;
 *   3. 403 (commerce sans l'option) reste « aucune commission » ; un réseau
 *      absent, une réponse illisible ou un 500 lèvent aussi. */
import assert from 'node:assert/strict';
import * as A from '../assets/planning/pay-statement-archive.js';
const { createArchive } = A, MAX_PAGES = A.MAX_PAGES || 100;

let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };
const P = { days: ['2026-11-01', '2026-11-30'] };
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body === undefined) throw new SyntaxError('bad'); return body; } });

/* 1 · pagination au-delà de la limite */
{
  let pages = 0;
  const transport = async (url) => {
    pages++;
    const at = /after=c(\d+)/.exec(url);
    const i = at ? +at[1] : 0;
    return res(200, { statements: [{ id: 's' + i }], nextCursor: 'c' + (i + 1), advances: {}, tillAdvances: [] });
  };
  const data = await createArchive('shop', transport).forPeriod(P);
  ok(pages === (MAX_PAGES || 100), 'it reads up to the page limit (' + pages + ')');
  ok(data.incomplete === true && typeof data.nextCursor === 'string' && data.nextCursor.length > 0, 'and says the list is incomplete, keeping the server cursor: ' + JSON.stringify({ incomplete: data.incomplete, nextCursor: data.nextCursor }));
  const short = await createArchive('shop', async (url) => res(200, { statements: [{ id: /after/.test(url) ? 'b' : 'a' }], nextCursor: /after/.test(url) ? null : 'x' })).forPeriod(P);
  ok(short.statements.length === 2 && !short.incomplete && short.nextCursor === null, 'a list that ends is complete');
}
/* 2 et 3 · commissions */
{
  const read = (r) => createArchive('shop', async () => r).commissions(P);
  await assert.rejects(read(res(500, { error: 'db' })), (e) => !!e.code, 'db error');
  ok(true, 'a « db » answer raises instead of paying zero commission');
  await assert.rejects(read(res(200, { error: 'db' })), (e) => !!e.code);
  ok(true, 'even with a 200 status');
  ok(JSON.stringify(await read(res(403, { error: 'feature-off' }))) === '{}', '403, commissions not enabled: no commission, as before');
  await assert.rejects(createArchive('shop', async () => { throw new TypeError('offline'); }).commissions(P), (e) => e.code === 'offline');
  ok(true, 'offline raises');
  await assert.rejects(read(res(200, undefined)), (e) => !!e.code);
  ok(true, 'an unreadable body raises');
  const fine = await read(res(200, { sellers: [{ memberId: 'm1', commissionCents: 1234 }, { memberId: 'm2', commissionCents: 0 }] }));
  ok(fine.m1 === 1234 && !('m2' in fine), 'a good answer maps member → cents');
}
/* L'écran : la liste incomplète se dit, et l'émission s'arrête sur des commissions illisibles. */
{
  const fs = await import('node:fs');
  const ui = fs.readFileSync(new URL('../assets/planning/pay-statement.js', import.meta.url), 'utf8');
  ok(/issuedIncomplete = data\.incomplete === true/.test(ui) && /c\.incomplete/.test(ui), 'the pay screen reads the incomplete flag and shows its note');
}
console.log(`\n${n} checks passed · pay-statement-archive-limits-test`);
