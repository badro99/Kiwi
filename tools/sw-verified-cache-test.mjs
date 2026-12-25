#!/usr/bin/env node
/* sw-verified-cache-test · un fichier estampillé n'entre au cache du SW que vérifié.
 *
 * 15 déc. 2026, Santos Rabat : juste après un déploiement, Cloudflare a servi
 * l'ANCIEN pos-boutique/checkout.js sous la NOUVELLE adresse (?v=418). Le SW
 * l'a gardé pour toujours (une URL estampillée ne se revalide pas), la caisse a
 * chargé deux versions d'elle-même et s'est ouverte vide deux heures.
 *
 * Ce test fait tourner le VRAI kiwi-sw.js dans un bac à sable (cache et réseau
 * simulés, horloge instantanée) et tient :
 *   A · SUMS (kiwi-sw.js) = tools/asset-stamps.json, asset par asset ;
 *   B · une copie fausse au premier essai est redemandée hors cache (&_kiwi=),
 *       la bonne est servie et rangée sous la vraie adresse ;
 *   C · toujours fausse : servie pour cette fois, jamais gardée ;
 *   D · juste du premier coup : un seul appel réseau, gardée ;
 *   E · une 404 n'est pas une vieille copie : pas de nouvel essai ;
 *   F · installation : une copie empoisonnée déjà en cache est remplacée, une
 *       copie juste n'est pas retéléchargée, et chaque fichier de SHELL qui a
 *       une empreinte se vérifie sur les octets du dépôt ;
 *   G · un fichier sans empreinte garde l'ancien comportement ;
 *   H · une mise à jour ne retélécharge que ce qui a changé : le reste passe de
 *       l'ancienne génération à la neuve, empreinte vérifiée ;
 *   I · des pages refusées (401 sans compte, 503) ne bloquent pas l'installation :
 *       Chrome ne laisse à un worker que 3 téléchargements à la fois, et une
 *       réponse que personne ne lit garde sa place.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const S = require('./stamps.js');
const ORIGIN = 'https://kiwi-os.com';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

const SW_SRC = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
const manifest = S.readManifest();

/* ── A · SUMS suit le manifeste ─────────────────────────────────────────── */
const block = SW_SRC.match(S.SUMS_RE);
ok(!!block, 'kiwi-sw.js porte un bloc SUMS');
ok(block && block[0] === S.swSumsBlock(manifest, SW_SRC), 'SUMS = tools/asset-stamps.json pour chaque fichier de SHELL (sinon : node tools/bump-stamp.js --sync)');

/* ── le bac à sable ─────────────────────────────────────────────────────── */
function boot({ cached = {}, older = {}, net, slots = Infinity }) {
  const handlers = {}, store = new Map(), before = new Map(), calls = [];
  const keyOf = (r) => (typeof r === 'string' ? new URL(r, ORIGIN).href : r.url);
  for (const [k, body] of Object.entries(cached)) store.set(new URL(k, ORIGIN).href, new Response(body));
  for (const [k, body] of Object.entries(older)) before.set(new URL(k, ORIGIN).href, new Response(body));   // la génération précédente
  const cache = {
    match: async (r) => { const h = store.get(keyOf(r)); return h ? h.clone() : undefined; },
    put: async (r, res) => { store.set(keyOf(r), new Response(await res.arrayBuffer(), { status: res.status })); },   // comme le vrai : put lit tout le corps
    add: async (r) => { const res = await ctx.fetch(r); if (!res.ok) throw new TypeError('Request failed'); await cache.put(r, res); },   // comme le vrai : un refus n'est jamais lu
    delete: async (r) => store.delete(keyOf(r)),
  };
  const basic = (res) => { Object.defineProperty(res, 'type', { value: 'basic' }); Object.defineProperty(res, 'redirected', { value: false }); return res; };
  /* Les places de Chrome : `slots` réponses en cours au plus, une place ne se rend
     que quand le corps est lu jusqu'au bout ou abandonné (body.cancel()). */
  let busy = 0; const queue = [];
  const release = () => { busy--; if (queue.length) queue.shift()(); };
  const slotted = async (url, n) => {
    if (busy >= slots) await new Promise((go) => queue.push(go));
    busy++;
    const res = await net(url, n), bytes = new Uint8Array(await res.arrayBuffer());
    const body = new ReadableStream({ pull(c) { if (bytes.length) c.enqueue(bytes); c.close(); release(); }, cancel: release }, { highWaterMark: 0 });
    return new Response(body, { status: res.status });
  };
  const ctx = vm.createContext({
    self: { addEventListener: (t, fn) => { handlers[t] = fn; }, location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim() {} } },
    caches: { match: async (r) => { const h = before.get(keyOf(r)); return h ? h.clone() : cache.match(r); }, open: async () => cache, keys: async () => [], delete: async () => true },
    fetch: async (r) => { const href = keyOf(r); calls.push(href); return basic(await (slots === Infinity ? net : slotted)(new URL(href), calls.length)); },
    setTimeout: (fn) => { Promise.resolve().then(fn); return 0; },   // horloge instantanée : les attentes du SW ne coûtent rien ici
    URL, Response, Promise, console, crypto: globalThis.crypto, TextEncoder,
  });
  vm.runInContext(SW_SRC, ctx, { filename: 'kiwi-sw.js' });
  const get = (href) => new Promise((resolve, reject) => {
    let answered = false;
    handlers.fetch({
      request: { method: 'GET', url: new URL(href, ORIGIN).href, mode: 'cors' },
      waitUntil: () => {},
      respondWith: (p) => { answered = true; Promise.resolve(p).then((res) => (res ? res.text() : null)).then(resolve, reject); },
    });
    if (!answered) resolve('(non intercepté)');
  });
  const install = () => new Promise((resolve, reject) => handlers.install({ waitUntil: (p) => Promise.resolve(p).then(resolve, reject) }));
  const has = async (href) => { const h = store.get(new URL(href, ORIGIN).href); return h ? h.clone().text() : null; };
  const tables = vm.runInContext('JSON.stringify({ SHELL, SUMS })', ctx);
  return { get, install, has, calls, store, ...JSON.parse(tables) };
}
{
  /* Les tables que le service worker tient vraiment une fois chargé. */
  const { SHELL, SUMS } = boot({ net: () => new Response('') });
  const named = new Set(SHELL.map((u) => u.replace(/^\//, '').split('?')[0]));
  ok(Object.keys(SUMS).every((f) => named.has(f)), 'un asset hors SHELL n’est pas nommé dans SUMS');
}

/* Un vrai fichier du dépôt, estampillé et présent dans SUMS. */
const pick = 'assets/pos-boutique/checkout.js';
const entry = manifest[pick];
ok(!!entry, `${pick} est dans le manifeste`);
const URLV = `/${pick}?v=${entry.v}`;
const GOOD = fs.readFileSync(path.join(ROOT, pick), 'utf8');
const OLD = GOOD.replace(/\?v=\d+/, '?v=1') + '\n// ancienne version\n';

/* ── B · faux puis juste ────────────────────────────────────────────────── */
{
  const w = boot({ net: (u, n) => new Response(u.searchParams.has('_kiwi') ? GOOD : OLD) });
  const body = await w.get(URLV);
  ok(body === GOOD, 'B · la copie fausse du premier essai n’est pas servie : la bonne arrive au second');
  ok(w.calls.length === 2 && /[?&]_kiwi=/.test(w.calls[1]), 'B · le second essai passe hors du cache de bord (&_kiwi=…)');
  ok((await w.has(URLV)) === GOOD, 'B · rangée sous la vraie adresse, sans le &_kiwi=');
  ok(![...w.store.keys()].some((k) => k.includes('_kiwi=')), 'B · aucune adresse &_kiwi= dans le cache');
}

/* ── C · toujours faux ──────────────────────────────────────────────────── */
{
  const w = boot({ net: () => new Response(OLD) });
  const body = await w.get(URLV);
  ok(body === OLD, 'C · après les essais, la dernière copie est servie pour cette fois');
  ok(w.calls.length === 3, `C · trois essais en tout (${w.calls.length})`);
  ok((await w.has(URLV)) === null, 'C · jamais gardée : le prochain chargement redemandera');
}

/* ── D · juste du premier coup ──────────────────────────────────────────── */
{
  const w = boot({ net: () => new Response(GOOD) });
  ok((await w.get(URLV)) === GOOD && w.calls.length === 1, 'D · un seul appel réseau');
  ok((await w.has(URLV)) === GOOD, 'D · gardée');
  const again = await w.get(URLV);
  ok(again === GOOD && w.calls.length === 1, 'D · ensuite servie du cache, sans réseau');
}

/* ── E · 404 ────────────────────────────────────────────────────────────── */
{
  const w = boot({ net: () => new Response('absent', { status: 404 }) });
  await w.get(URLV);
  ok(w.calls.length === 1, 'E · une 404 ne relance pas d’essais');
  ok((await w.has(URLV)) === null, 'E · une 404 ne se garde pas');
}

/* ── F · installation ───────────────────────────────────────────────────── */
{
  const { SHELL: shell } = boot({ net: () => new Response('') });
  ok(shell.includes(URLV), `F · ${URLV} est dans SHELL`);
  const sure = shell.filter((u) => { const m = u.match(/^\/([^?]+)\?v=(\d+)$/); return m && manifest[m[1]] && manifest[m[1]].v === m[2]; });
  ok(sure.length > 600, `F · ${sure.length} fichiers de SHELL ont une empreinte`);
  const repo = (u) => { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('absent', { status: 404 }); };
  const goodNeighbour = sure.find((u) => u !== URLV);
  const w = boot({
    cached: { [URLV]: OLD, [goodNeighbour]: fs.readFileSync(path.join(ROOT, goodNeighbour.slice(1).split('?')[0])) },
    net: (u, n) => (u.pathname === '/' + pick && !u.searchParams.has('_kiwi') ? new Response(OLD) : repo(u)),
  });
  await w.install();
  ok((await w.has(URLV)) === GOOD, 'F · la copie empoisonnée du cache est remplacée par la bonne à l’installation');
  ok(!w.calls.includes(new URL(goodNeighbour, ORIGIN).href), 'F · une copie juste déjà en cache n’est pas retéléchargée');
  let bad = 0;
  for (const u of sure) { const b = await w.has(u); if (b == null) bad++; }
  ok(bad === 0, `F · chaque fichier de SHELL à empreinte se vérifie et se garde (${sure.length - bad}/${sure.length})`);
}

/* ── G · sans empreinte ─────────────────────────────────────────────────── */
{
  const w = boot({ net: () => new Response('x') });
  ok((await w.get('/assets/nexiste-pas.js?v=3')) === 'x' && w.calls.length === 1, 'G · un fichier sans empreinte part au réseau une fois, comme avant');
  ok((await w.has('/assets/nexiste-pas.js?v=3')) === 'x', 'G · et se garde comme avant');
}

/* ── H · mise à jour ────────────────────────────────────────────────────── */
{
  const { SHELL: shell } = boot({ net: () => new Response('') });
  const sure = shell.filter((u) => { const m = u.match(/^\/([^?]+)\?v=(\d+)$/); return m && manifest[m[1]] && manifest[m[1]].v === m[2]; });
  const bytes = (u) => fs.readFileSync(path.join(ROOT, u.slice(1).split('?')[0]));
  const older = Object.fromEntries(sure.map((u) => [u, bytes(u)]));
  const [poisoned, moved] = sure.filter((u) => u !== URLV);
  older[poisoned] = 'une vieille copie rangée sous la nouvelle adresse';
  delete older[moved];                                                       // ce fichier vient de changer d'estampille
  const w = boot({ older, net: (u) => { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('absent', { status: 404 }); } });
  await w.install();
  const asked = new Set(w.calls.filter((c) => sure.some((u) => new URL(u, ORIGIN).href === c)));
  ok(asked.size === 2 && asked.has(new URL(poisoned, ORIGIN).href) && asked.has(new URL(moved, ORIGIN).href),
    `H · sur ${sure.length} fichiers, seuls le fichier changé et la copie fausse redescendent (${asked.size})`);
  let kept = 0; for (const u of sure) if ((await w.has(u)) === bytes(u).toString('utf8')) kept++;
  ok(kept === sure.length, `H · la génération neuve a pourtant tout, au bon contenu (${kept}/${sure.length})`);
  /* Les photos du pressing s'affichent hors ligne : l'adresse que la caisse demande est, au caractère près, celle qui est gardée. */
  const till = vm.createContext({ window: {} });
  const ops = fs.readFileSync(path.join(ROOT, 'assets/pressing-ops.js'), 'utf8');
  vm.runInContext(ops.slice(ops.indexOf('/* ── Garment product art')), till, { filename: 'pressing-ops.js' });
  const icons = till.window.KiwiPressingGarmentIcons;
  const photos = icons.ids.map((id) => ({ id })).concat([{ id: 'costume', variantId: '3p' }, { id: 'tapis', variantId: 's' }, { id: 'tapis', variantId: 'm' }, { id: 'tapis', variantId: 'l' }])
    .map((item) => '/' + icons.render(item).match(/ src="([^"]+)"/)[1]);
  const lost = photos.filter((u) => !sure.includes(u));
  ok(photos.length > 25 && !lost.length, `H · les ${new Set(photos).size} photos du pressing sont gardées sous l'adresse affichée ${lost.slice(0, 2)}`);
}

/* ── I · des pages refusées ─────────────────────────────────────────────── */
/* 25 déc. 2026 : sans compte (téléphone d'un serveur, premier passage), quatre
   pages de SHELL répondent 401. Leurs réponses, jamais lues, prenaient les trois
   places de Chrome : 2 fichiers gardés sur 794, et rien hors ligne. */
{
  const GATED = ['/kiwi-ecran-client.html', '/dashboard.html', '/kiwi-caisse.html', '/kiwi-cuisine.html'];
  const { SHELL: shell } = boot({ net: () => new Response('') });
  ok(GATED.every((u) => shell.includes(u)), 'I · les quatre pages à compte sont dans SHELL');
  const repo = (u) => { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('absent', { status: 404 }); };
  const late = () => new Promise((r) => setTimeout(r, 8000, 'bloquée'));
  const absent = shell.filter((u) => /\?v=/.test(u)).slice(0, 4);
  for (const [name, refused, status] of [['pages sans compte (401)', GATED, 401], ['base muette (503)', GATED, 503], ['fichiers estampillés absents (404)', absent, 404]]) {
    const gone = new Set(refused.map((u) => u.split('?')[0]));
    const w = boot({ slots: 3, net: (u) => (gone.has(u.pathname) ? new Response('page de connexion', { status }) : repo(u)) });
    const end = await Promise.race([w.install().then(() => 'finie'), late()]);
    ok(end === 'finie', `I · ${name} : l'installation se termine (${end}, ${w.store.size} fichiers)`);
    const kept = shell.filter((u) => fs.existsSync(path.join(ROOT, u.split('?')[0])) && !gone.has(u.split('?')[0]));
    let have = 0; for (const u of kept) if (w.store.has(new URL(u, ORIGIN).href)) have++;
    ok(have === kept.length, `I · ${name} : tout le reste est gardé (${have}/${kept.length})`);
    ok(refused.every((u) => !w.store.has(new URL(u, ORIGIN).href)), `I · ${name} : aucune réponse refusée n'entre au cache`);
  }
  /* En service : une copie est servie du cache pendant qu'on la redemande derrière. Un refus reçu là non plus ne garde pas sa place. */
  const free = shell.filter((u) => !/\?v=/.test(u) && /^\/(assets|images)\//.test(u)).slice(0, 4);
  const w = boot({ slots: 3, cached: Object.fromEntries(free.map((u) => [u, 'copie'])), net: (u) => (free.includes(u.pathname) ? new Response('panne', { status: 503 }) : new Response('neuf')) });
  for (const u of free) await w.get(u);
  const next = await Promise.race([w.get('/assets/autre.js?v=3'), late()]);
  ok(free.length === 4 && next === 'neuf', `I · quatre copies servies pendant une panne : le fichier suivant arrive (${next})`);
  ok((await w.has(free[0])) === 'copie', 'I · et la bonne copie reste');
}

console.log(`\n${fail ? '✗' : '✓'} sw-verified-cache-test · ${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
