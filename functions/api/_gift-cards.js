/* Les cartes cadeaux : un avoir qu'on achète.
 *
 * L'argent entre (espèces au tiroir, carte, virement), la boutique doit la
 * valeur de la carte : c'est une dette au registre des avoirs (store_credits).
 * Cet argent compte le jour où il entre, comme un acompte : la caisse l'envoie
 * en ligne « Carte cadeau » (assets/pos-boutique/gift-card.js › giftSale) par
 * /api/sale. Dépensée, la carte vaut 0, comme tout avoir : jamais deux fois. Une
 * boutique « à la vente » (features.revenueAtSale) compte les articles le jour
 * où la carte les paie, et laisse sa ligne de côté comme un « Règlement acompte ».
 *
 *   · code CC- + 12 signes sans sosies (alphabet de Crockford, comme les avoirs) ;
 *   · motif « Carte cadeau », valable un an (jusqu'à la bascule du jour J+365) ;
 *   · original_sale_id « gift:<id> » : jamais un vrai ticket, donc jamais pris
 *     dans le plafond des avoirs d'un retour ; original_ref = le moyen de paiement ;
 *   · 10 à 20 000 MAD ; rejouable par l'identifiant de requête ;
 *   · autorité d'un avoir (store-credits.js › issueAuthority) : l'accord du
 *     responsable lié à « gift:<id> » et au montant ; c'est lui l'émetteur ;
 *   · annuler la ligne « Carte cadeau » annule la carte dans le même lot, tant
 *     que rien n'a été dépensé dessus (giftVoid, pour sale/cancel.js et la console
 *     Kiwi, admin/sales.js) ; la ligne ne se rembourse pas et ne donne pas d'avoir.
 * tools/gift-card-test.mjs, tools/gift-card-money-test.mjs */
import { creditExpiry, view } from './store-credits.js';

export const GIFT_MIN_CENTS = 1000;
export const GIFT_MAX_CENTS = 2000000;
export const GIFT_METHODS = ['cash', 'card', 'transfer'];
export const GIFT_REASON = 'Carte cadeau';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function giftCode() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return 'CC-' + Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/* La ligne du journal qui a encaissé une carte : « Carte cadeau CC-1234 ». Un
   article nommé « Carte cadeau » au catalogue donne son nom à sa vente, sans CC-. */
export const isGiftSale = (sale) => /^Carte cadeau CC-/.test(String((sale && sale.label) || ''));

/* La carte née de cette ligne, ou null. La caisse envoie « sale-<requête> » et le
   serveur en garde la fin (assets/live-link.js › stableId) : la même que celle de
   l'identifiant de la carte. Une ligne qui porte la fin du code d'une carte encore bonne
   sans que son identifiant la désigne (`unsure`) n'est pas devinée : elle attend que la
   carte soit annulée d'abord, au lieu de partir en la laissant dépensable. */
export async function giftCardOfSale(env, merchant, sale) {
  if (!isGiftSale(sale)) return null;
  const tail = String(sale.id || '').slice(-32), end = (/CC-([0-9A-Z]{4})/.exec(sale.label) || [])[1] || '';
  const rows = (await env.DB.prepare(
    `SELECT id, code, amount_cents, balance_cents, status FROM store_credits
      WHERE merchant = ? AND original_sale_id LIKE 'gift:%' AND (substr(id, -32) = ? OR substr(code, -4) = ?) LIMIT 20`
  ).bind(merchant, tail, end).all()).results || [];
  const own = tail.length === 32 && rows.find((row) => String(row.id).slice(-32) === tail);
  if (own) return own;
  const near = rows.find((row) => row.status !== 'cancelled');
  return near ? { ...near, unsure: true } : null;
}
/* Pourquoi la vente de cette carte ne s'annule pas, ou ''. */
export const giftRefusal = (card) => !card || card.status === 'cancelled' ? '' : card.unsure ? 'gift-card-unresolved'
  : Number(card.balance_cents) < Number(card.amount_cents) ? 'gift-card-used' : '';
/* Un lot entier (console Kiwi : plusieurs ventes d'un geste) tombe si la carte sert entre la
   lecture et l'écriture : `action` est NOT NULL, cette ligne ne peut donc que faire échouer le lot. */
export const giftHold = (env, merchant, saleId, card, ts) => env.DB.prepare(
  `INSERT INTO sale_audit (merchant, sale_id, action, ts) SELECT merchant, ?, NULL, ? FROM store_credits
    WHERE merchant = ? AND id = ? AND status <> 'cancelled' AND balance_cents < amount_cents`).bind(saleId, ts, merchant, card.id);

/* Annuler la vente d'une carte : `guard` et `args` complètent le UPDATE de la
   vente (refusé dès qu'une caisse a dépensé la carte entre-temps), `statements`
   retire la carte dans le même lot, si CETTE annulation a eu lieu. */
export function giftVoid(env, merchant, saleId, card, ts, actor) {
  if (!card) return { guard: '', args: [], statements: [] };
  const eventId = `void:${merchant}:${saleId}:gift`;
  return {
    guard: `AND NOT EXISTS (SELECT 1 FROM store_credits WHERE merchant = ? AND id = ? AND status <> 'cancelled' AND balance_cents < amount_cents)`,
    args: [merchant, card.id],
    statements: [
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, merchant, id, code, 'cancel', balance_cents, 0, ?, ?, 'Vente de la carte annulée', ?
           FROM store_credits WHERE merchant = ? AND id = ? AND status = 'active'
            AND EXISTS (SELECT 1 FROM sales WHERE merchant = ? AND id = ? AND void_ts = ?)`
      ).bind(eventId, saleId, actor || '', ts, merchant, card.id, merchant, saleId, ts),
      env.DB.prepare(
        `UPDATE store_credits SET balance_cents = 0, status = 'cancelled', last_event_id = ?, updated_ts = ?
          WHERE merchant = ? AND id = ? AND status = 'active'
            AND EXISTS (SELECT 1 FROM store_credit_events WHERE merchant = ? AND id = ?)`
      ).bind(eventId, ts, merchant, card.id, merchant, eventId),
    ],
  };
}

export async function sellGiftCard(env, merchant, body, { requestId, eventId, actor, at, json }) {
  const cents = Math.round(Number(body && body.amountCents));
  if (!Number.isSafeInteger(cents) || cents < GIFT_MIN_CENTS || cents > GIFT_MAX_CENTS) return json({ error: 'bad-amount' }, 400);
  const method = clean(body && body.method, 20);
  if (!GIFT_METHODS.includes(method)) return json({ error: 'bad-method' }, 400);
  const holder = clean(body && body.customerName, 120) || 'Porteur du bon';
  const expiresAt = await creditExpiry(env, merchant, at, { expiresAt: at + 365 * 86400000 });   // un an, jamais « sans fin » à la demande de la caisse
  const detail = JSON.stringify({ gift: true, method, note: clean(body && body.note, 300) });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = giftCode();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credits
           (id, merchant, code, customer_id, customer_name, original_sale_id, original_ref,
            amount_cents, balance_cents, status, expires_ts, reason, issued_by, last_event_id, created_ts, updated_ts)
         SELECT ?, ?, ?, '', ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM store_credits WHERE merchant = ? AND code = ?)`
      ).bind(requestId, merchant, code, holder, 'gift:' + requestId, method, cents, cents, expiresAt,
        GIFT_REASON, actor, eventId, at, at, merchant, code),
      env.DB.prepare(
        `INSERT OR IGNORE INTO store_credit_events
           (id, merchant, credit_id, code, action, amount_cents, balance_after_cents, ref_id, actor, detail, ts)
         SELECT ?, ?, id, code, 'issue', ?, balance_cents, original_sale_id, ?, ?, ?
           FROM store_credits WHERE merchant = ? AND id = ? AND last_event_id = ?`
      ).bind(eventId, merchant, cents, actor, detail, at, merchant, requestId, eventId),
    ]);
    const credit = await env.DB.prepare('SELECT * FROM store_credits WHERE merchant = ? AND id = ?').bind(merchant, requestId).first();
    if (credit) return json({ ok: true, credit: view(credit) });
  }
  return json({ error: 'gift-card-unavailable' }, 503);
}
