// Le corps JSON d'une requête, compressé ou non (assets/big-body.mjs).
//
// Un catalogue de 5 000 articles pèse 4,9 Mo et repart à chaque vente. Le
// navigateur l'envoie en gzip et l'écrit dans l'adresse (?body=gzip). Tout le
// reste passe par request.json(), inchangé.
//
// MAX_CHARS borne ce qui sort de la compression : quelques Ko peuvent en
// contenir des centaines de Mo, et une requête a 128 Mo de mémoire en tout.
// 7 000 articles font environ 7 Mo.

export const MAX_CHARS = 24_000_000;

/** @param {Request} request @param {number} [max] @returns {Promise<any>} */
export async function readJson(request, max = MAX_CHARS) {
  if (new URL(request.url).searchParams.get('body') !== 'gzip') return request.json();
  if (!request.body) throw new Error('empty-body');
  const reader = request.body.pipeThrough(new DecompressionStream('gzip')).getReader(), decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    if (text.length > max) { await reader.cancel().catch(() => {}); throw new Error('body-too-large'); }
  }
  return JSON.parse(text + decoder.decode());
}
