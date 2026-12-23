/* tools/indexnow.mjs : seules nos pages publiques partent, et seulement une fois en ligne. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pick, send, SITE, KEY } from './indexnow.mjs';

const root = new URL('../', import.meta.url);
assert.equal(fs.readFileSync(new URL(`${KEY}.txt`, root), 'utf8'), KEY, 'le fichier public contient la clé, rien d’autre');
assert.ok(JSON.parse(fs.readFileSync(new URL('_routes.json', root), 'utf8')).exclude.includes(`/${KEY}.txt`), 'la clé se lit sans compte');

const row = (url, day) => `<url><loc>${url}</loc><lastmod>${day}</lastmod></url>`;
const sample = row(`${SITE}/fr/`, '2026-12-01') + row(`${SITE}/ar/من-نحن/`, '2026-12-23') + row('https://ailleurs.example/', '2026-12-23');
assert.deepEqual(pick(sample, '2026-12-20'), [`${SITE}/ar/%D9%85%D9%86-%D9%86%D8%AD%D9%86/`], 'la date et le site filtrent, l’arabe est encodé');
/* Lancé comme à la main : il montre tout le sitemap et n'envoie rien. */
const shown = execFileSync(process.execPath, [fileURLToPath(new URL('tools/indexnow.mjs', root)), '--days=9999'], { encoding: 'utf8' }).trim().split('\n');
const last = shown.pop();
assert.equal(new Set(shown).size, shown.length); assert.ok(shown.length > 100 && shown.every((url) => url.startsWith(`${SITE}/`)), 'tout le sitemap se lit');
assert.match(last, /Rien n’est parti/, 'sans --send, rien ne part');

/* Un faux réseau : ce que répond chaque adresse, et ce qui a été envoyé. */
const net = (status) => { const posts = []; const get = async (url, init = {}) => { if (init.method === 'POST') posts.push(JSON.parse(init.body)); return { status: status[url] ?? 404, text: async () => (url.endsWith('.txt') ? status.key ?? '' : '') }; }; return { get, posts }; };
const [a, b, key, api] = [`${SITE}/fr/`, `${SITE}/en/`, `${SITE}/${KEY}.txt`, 'https://api.indexnow.org/indexnow'];
{ const n = net({ [a]: 200, [b]: 200, [api]: 200 }); const r = await send([a, b], n.get); assert.ok(r.refused); assert.equal(n.posts.length, 0, 'sans clé en ligne, rien ne part'); }
{ const n = net({ [key]: 200, key: '<html>connexion</html>', [a]: 200, [api]: 200 }); assert.ok((await send([a], n.get)).refused, 'une page de connexion n’est pas la clé'); assert.equal(n.posts.length, 0); }
{ const n = net({ [key]: 200, key: KEY, [a]: 200, [b]: 404, [api]: 202 }); const r = await send([a, b], n.get);
  assert.deepEqual([r.sent, r.missing, r.status], [[a], [b], 202]); assert.deepEqual(n.posts, [{ host: 'kiwi-os.com', key: KEY, keyLocation: key, urlList: [a] }], 'une page absente ne part pas'); }
{ const n = net({ [key]: 200, key: KEY, [api]: 200 }); assert.ok((await send([a], n.get)).refused); assert.equal(n.posts.length, 0); }
console.log('✓ indexnow : la clé se lit, seules les pages en ligne partent');
