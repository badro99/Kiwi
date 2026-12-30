/* Rapports › Résumé · « Argent du patron » (Athletica Wear, 15 déc. 2026 :
 * « on a oublié l'investissement de départ, alors comment savoir si le
 * commerce est en plus ou en moins ? »).
 *
 * Le document `capital` (store_docs, lu et écrit par le seul patron, comme
 * `expenses`) tient ce qui n'est ni une vente ni une dépense :
 *
 *   own      l'argent que le patron a mis dans le commerce (le départ, un
 *            renfort) : il entre, ce n'est pas une vente ;
 *   loan     un prêt reçu : il entre, et il reste à rembourser ;
 *   draw     l'argent que le patron a repris pour lui : il sort, ce n'est pas
 *            une dépense ;
 *   repay    un remboursement du prêt : il sort, la dette baisse ;
 *   transit  de la marchandise payée au fournisseur et pas encore reçue :
 *            l'argent est parti, mais le commerce possède encore ce qu'il a
 *            payé. Une fois reçue (`received`, `receivedDate`), elle SORT de
 *            Kiwi (le patron, 15 déc. 2026) : le patron saisit les pièces dans
 *            l'inventaire à leur prix d'achat, transport et frais compris, et
 *            c'est ce stock qui fait la valeur. Ce qui a été payé au
 *            fournisseur ne colle presque jamais à ce qui arrive (300 de
 *            livraison en plus), on ne compare donc plus les deux.
 *
 * Boutique et maison seulement pour l'instant (le patron, 15 déc. 2026). */

export const CAPITAL_KINDS = ['own', 'loan', 'draw', 'repay', 'transit'];
export const CAPITAL_TRADES = new Set(['boutique', 'maison', 'epicerie']);

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/* Les montants de la période, en centimes. `fromDay` vide : tout ce qui est
   arrivé jusqu'à `toDay` (une période qui part de l'ouverture compte aussi
   l'argent mis AVANT la première vente : c'est souvent tout l'investissement). */
export function capitalIn(list, fromDay, toDay) {
  const t = { own: 0, loan: 0, draw: 0, repay: 0, transit: 0, enRoute: 0 };
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || x.deleted || !CAPITAL_KINDS.includes(x.kind)) continue;
    const day = String(x.date || '').slice(0, 10);
    if (!isDay(day) || day > toDay || (fromDay && day < fromDay)) continue;
    const c = Math.round(num(x.amountCents));
    if (!(c > 0)) continue;
    /* Reçue au plus tard le dernier jour de la période : elle n'existe plus
       ici, le stock saisi la remplace. Reçue après : encore en route alors. */
    if (x.kind === 'transit' && x.received && (!isDay(x.receivedDate) || x.receivedDate <= toDay)) continue;
    t[x.kind] += c;
    if (x.kind === 'transit') t.enRoute += c;
  }
  return t;
}

async function tradeOf(env, merchant) {
  try {
    const r = await env.DB.prepare('SELECT type FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    return String((r && r.type) || '');
  } catch (_) { return ''; }
}

/* La liste du patron pour ce magasin, ou null si son métier n'a pas encore
   « Argent du patron ». */
export async function capitalList(env, merchant) {
  if (!CAPITAL_TRADES.has(await tradeOf(env, merchant))) return null;
  try {
    const row = await env.DB.prepare(`SELECT data FROM store_docs WHERE merchant = ? AND feature = 'capital'`).bind(merchant).first();
    const list = row && row.data ? JSON.parse(row.data).list : [];
    return Array.isArray(list) ? list : [];
  } catch (_) { return []; }
}
