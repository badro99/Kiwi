#!/usr/bin/env node
/* Prévient Bing des pages nouvelles ou changées (https://www.indexnow.org) :
 * ChatGPT, Copilot et DuckDuckGo cherchent dans Bing. Sans compte, sans rien de
 * secret : la clé est un fichier public à la racine du site, elle prouve
 * seulement que l'envoi vient de nous. Google n'écoute pas IndexNow, il relit
 * sitemap.xml.
 *
 *   node tools/indexnow.mjs             montre ce qui partirait (7 derniers jours)
 *   node tools/indexnow.mjs --days=30   plus loin en arrière
 *   node tools/indexnow.mjs --send      envoie, si la clé et chaque page répondent en ligne
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://kiwi-os.com';
export const KEY = 'kiwi-os-indexnow-9d41c7e2b8';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Les adresses du sitemap dont la date est au moins `since` (AAAA-MM-JJ). */
export function pick(sitemap, since) {
  return [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d\d-\d\d)<\/lastmod>/g)]
    .filter(([, url, day]) => url.startsWith(`${SITE}/`) && day >= since).map(([, url]) => encodeURI(decodeURI(url)));
}

/* Ne part que ce qui est vraiment en ligne : une page annoncée trop tôt est une
 * erreur 404 enregistrée chez Bing. */
export async function send(urls, get = fetch) {
  const keyLocation = `${SITE}/${KEY}.txt`;
  const key = await get(keyLocation);
  if (key.status !== 200 || (await key.text()).trim() !== KEY) return { sent: [], refused: 'la clé n’est pas encore en ligne' };
  const live = [], missing = [];
  for (const url of urls) ((await get(url, { redirect: 'manual' })).status === 200 ? live : missing).push(url);
  if (!live.length) return { sent: [], missing, refused: 'aucune de ces pages n’est en ligne' };
  const answer = await get(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation, urlList: live }) });
  return { sent: live, missing, status: answer.status };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const days = Number((process.argv.find((a) => a.startsWith('--days=')) || '--days=7').slice(7));
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const urls = pick(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8'), since);
  urls.forEach((url) => console.log(decodeURI(url)));
  if (!process.argv.includes('--send')) console.log(`${urls.length} pages changées depuis le ${since}. Rien n’est parti : ajoutez --send.`);
  else {
    const r = await send(urls);
    (r.missing || []).forEach((url) => console.log(`pas en ligne : ${decodeURI(url)}`));
    console.log(r.refused ? `Rien n’est parti : ${r.refused}.` : `${r.sent.length} pages annoncées, réponse ${r.status}.`);
    process.exitCode = r.refused || r.status >= 300 ? 1 : 0;
  }
}
