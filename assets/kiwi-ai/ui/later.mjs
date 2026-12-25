/* Kiwi AI · un fichier qui n'arrive que quand on en a besoin (l'atelier des PDF et des Excel). */
import { LATER } from 'kiwi:later';

const open = {};
/* Juste après une mise en ligne, le cache peut rendre l'ancien fichier sous la nouvelle adresse (kiwi-sw.js, 15 déc. 2026) :
 * chaque fichier porte son empreinte, et un ancien se redemande une fois sous une autre adresse. */
async function get(k) {
  const [url, print] = LATER[k], m = await import(url); if (m.PRINT === print) return m;
  const again = await import(`${url}&again=${Date.now().toString(36)}`); if (again.PRINT !== print) throw new Error('kiwi-ai: ' + k + ' pas encore à jour'); return again;
}
export const later = (k) => open[k] || (open[k] = get(k).catch((e) => { delete open[k]; throw e; }));
