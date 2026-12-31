/* Un gros document part compressé (31 déc. 2026).
 *
 * Chaque vente renvoie le catalogue entier : 4,9 Mo chez un supermarché de
 * 5 000 articles, avec 15 s pour passer. Sur une ligne qui envoie 1 Mbit/s il
 * en faut 40 : l'envoi était coupé, puis repris, sans jamais arriver, et le
 * stock ne quittait plus la caisse. Compressé, le même document pèse 0,3 Mo.
 *
 * L'enveloppe se dit dans l'adresse (?body=gzip), pas dans un en-tête : le
 * serveur la rouvre dans functions/api/_big-body.js. Un navigateur sans
 * CompressionStream, ou un serveur qui ne la connaît pas (400), reçoit le
 * document tel quel, comme avant, avec le temps qu'il lui faut. */
export const BIG = 200000;
const ZIPPED_MS = 45000, PLAIN_MS = 90000;
let refused = false;

async function zip(text) {
  if (refused || typeof CompressionStream !== 'function') return null;
  try { return await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
  catch (_) { return null; }
}

/* send : deadlineFetch (assets/request-deadline.mjs). */
export async function postBig(send, url, text) {
  const post = (to, body, ms) => send(to, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, ms);
  const body = await zip(text);
  if (body) {
    const res = await post(url + (url.includes('?') ? '&' : '?') + 'body=gzip', body, ZIPPED_MS);
    if (res.status !== 400) return res;
    refused = true;
  }
  return post(url, text, PLAIN_MS);
}
