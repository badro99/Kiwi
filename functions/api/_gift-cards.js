/* Les cartes cadeaux : un avoir qu'on achète.
 *
 * L'argent entre (espèces au tiroir, carte, virement), la boutique doit la
 * valeur de la carte : c'est une dette au registre des avoirs (store_credits),
 * pas une vente. Aucune ligne `sales` n'est écrite ici, le chiffre d'affaires
 * ne bouge pas ; il naît quand la carte paie des articles (action « redeem »
 * existante, une vente réglée en avoir). Le tiroir, lui, compte les espèces par
 * un mouvement d'entrée que la caisse inscrit à son poste (assets/pos-boutique/gift-card.js).
 *
 *   · code CC- + 12 signes sans sosies (alphabet de Crockford, comme les avoirs) ;
 *   · motif « Carte cadeau », valable un an (jusqu'à la bascule du jour J+365) ;
 *   · original_sale_id « gift:<id> » : jamais un vrai ticket, donc jamais pris
 *     dans le plafond des avoirs d'un retour ; original_ref = le moyen de paiement ;
 *   · 10 à 20 000 MAD ; rejouable par l'identifiant de requête ;
 *   · autorité d'un avoir (store-credits.js › issueAuthority) : l'accord du
 *     responsable lié à « gift:<id> » et au montant ; c'est lui l'émetteur.
 * tools/gift-card-test.mjs */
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
