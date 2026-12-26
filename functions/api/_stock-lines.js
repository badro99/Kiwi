/* L'HISTORIQUE DU STOCK QUE LE SERVEUR BOUGE LUI-MÊME (boutique, maison).
 *
 * Une caisse ou un tableau de bord qui change un stock écrit aussitôt sa ligne
 * dans inventory_movements (assets/maison-stock-movements.js). Le serveur, lui,
 * pousse ses mouvements droit dans le catalogue : comptage validé, transfert
 * entre boutiques, livraison confirmée, commande en ligne. Aucun appareil ne les
 * raconte (recevoir le catalogue d'un autre n'écrit rien au journal), donc le
 * stock changeait sans date ni auteur, et la page « Mouvements de stock »
 * restait muette sur une pièce volée constatée au comptage (25 déc. 2026).
 *
 * writeStockLines() s'appelle APRÈS l'écriture du catalogue, une fois celle-ci
 * sûre. Le stock est déjà juste : elle ne lève donc jamais et ne fait rien
 * échouer. Une ligne manquée (base muette au mauvais moment) revient au
 * mouvement suivant : on relit les mouvements du serveur des trois derniers
 * jours, et l'identifiant de la ligne, tiré de celui du mouvement, interdit le
 * doublon. Pas de rattrapage plus ancien : un appareil ne garde que 6 000 lignes
 * et les replie dans l'ordre d'arrivée (assets/inventory-ledger.js).
 *
 * Rien ici n'écrit de phrase : le type, la source et les noms propres partent en
 * données, et chaque écran les dit dans sa langue. */
import { poke } from './_live.js';

const HEAL_MS = 3 * 86400000;
const SETTLED_MS = 120000;      // celui qui vient d'écrire raconte mieux que nous : on lui laisse deux minutes
const HEAL_MAX = 1000;
const CHUNK = 400;
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* Qui a écrit ce mouvement : le préfixe de son identifiant le dit. Les appareils
 * en ont un autre (six caractères au hasard, boutique-catalog-parts.js). */
const KINDS = [
  { re: /^cnt-/, plus: ['comptage-in', 'count'], minus: ['comptage-out', 'count'], ref: 'count', source: 'dashboard' },
  { re: /^trf-/, plus: ['transfert-in', 'transfer-in'], minus: ['transfert-out', 'transfer-out'], ref: 'transfer', source: 'caisse' },
  { re: /^dlv-/, minus: ['vente', 'sale'], ref: 'sale', source: 'livraison' },
  { re: /^so-/, minus: ['vente', 'sale'], ref: 'sale', source: 'en-ligne' },
  { re: /^s[xr]-/, plus: ['retour-client', 'sale-reversal'], ref: 'sale', source: 'en-ligne' },
  { re: /^ini-/, plus: ['initial', 'opening'], ref: 'import', source: 'import' },
];
export function lineKind(move) {
  const d = Math.round(num(move && move.d));
  const k = d ? KINDS.find((x) => x.re.test(str(move.id, 64))) : null;
  const pair = k ? (d > 0 ? k.plus : k.minus) : null;
  return k && pair ? { type: pair[0], reason: pair[1], refType: k.ref, source: k.source } : null;
}

/* Le libellé d'une déclinaison, comme le navigateur l'écrit (variantLabel). */
function variantLabel(v) {
  const bits = [];
  if (v.size) bits.push(String(v.size));
  if (v.colorLabel && String(v.colorId || '') !== 'unique') bits.push(String(v.colorLabel));
  return bits.join(' · ');
}

/* Le stock avant et après chaque mouvement. Un mouvement plus vieux que le socle
 * est déjà dedans (materialize) : il n'a rien changé, il n'a donc pas de ligne.
 * `fresh` : ceux qu'on vient de poser se comptent à rebours du stock d'aujourd'hui.
 * Une commande passée il y a une heure et reçue à l'instant fait passer le rayon
 * de 10 à 6 maintenant ; rangée à son heure, sa ligne disait « 7 → 3 », un compte
 * que personne n'avait vu. Une ligne retrouvée après coup suit l'ordre du temps. */
function walk(data, vids, fresh) {
  const base = new Map(), by = new Map(), out = new Map();
  (data.variants || []).forEach((v) => {
    if (!v || !vids.has(v.id)) return;
    base.set(v.id, { v, n: v.base != null ? num(v.base) : Math.max(0, num(v.stock)), at: num(v.baseAt || v.stockAt) });
    by.set(v.id, []);
  });
  (data.moves || []).forEach((m) => { if (m && by.has(m.vid) && num(m.at) > base.get(m.vid).at) by.get(m.vid).push(m); });
  by.forEach((list, vid) => {
    const slot = base.get(vid);
    let n = slot.n;
    if (fresh) {
      n = list.reduce((sum, m) => sum + num(m.d), n);
      list.filter((m) => fresh.has(m.id)).reverse().forEach((m) => {
        out.set(m.id, { v: slot.v, before: Math.round(n - num(m.d)), after: Math.round(n) });
        n -= num(m.d);
      });
      return;
    }
    list.map((m, i) => ({ m, i })).sort((a, b) => num(a.m.at) - num(b.m.at) || a.i - b.i).forEach(({ m }) => {
      const before = n;
      n += num(m.d);
      out.set(m.id, { v: slot.v, before: Math.round(before), after: Math.round(n) });
    });
  });
  return out;
}

/* L'id d'une ligne est unique pour TOUS les magasins (clé primaire sans
 * merchant), et deux boutiques Kiwi peuvent suivre la même commande Shopify :
 * huit caractères du magasin devant, 80 au total (la coupe des appareils). */
const hex = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');
async function lineTag(merchant) { return 'sv' + (await hex(merchant)).slice(0, 8) + '-'; }
/* Un appareil n'envoie jamais un tel identifiant : glissé avant la nôtre, sa ligne
 * prendrait la place de la vraie (INSERT OR IGNORE). movements.js le refuse. */
export const SERVER_LINE = /^sv[0-9a-f]{8}-/;

/* Un identifiant de mouvement tient en 64 caractères (catalog.js › sanitize le
 * coupe) : deux tailles aux noms longs, dans un même comptage, recevaient une
 * fois coupées le même identifiant, et l'écart de la seconde disparaissait. */
export async function countMoveId(countId, vid) {
  const full = `cnt-${countId}-${vid}`;
  return full.length <= 64 ? full : 'cnt-' + (await hex(full)).slice(0, 40);
}

/* Les lignes à écrire. `say(move)` complète ce que le mouvement ne porte pas :
 * { ref, label, note, actor, by, lossReason }. */
/** @param {any} data @param {any} moves @param {{ say?: any, module?: string, tag?: string, fresh?: boolean }} [opts] */
export function stockLines(data, moves, { say, module, tag = '', fresh = false } = {}) {
  const wanted = (moves || []).filter((m) => m && m.id && lineKind(m));
  const at = walk(data, new Set(wanted.map((m) => m.vid)), fresh && new Set(wanted.map((m) => m.id)));
  const variants = new Map((data.variants || []).map((v) => [v && v.id, v]));
  const products = new Map((data.products || []).map((p) => [p && p.id, p]));
  const categories = new Map((data.categories || []).map((c) => [c && c.id, c]));
  return wanted.map((m) => {
    /* Une déclinaison créée avec du stock n'a pas de mouvement : elle naît à ce compte. */
    const born = /^ini-/.test(m.id) && variants.get(m.vid);
    const pos = born ? { v: born, before: 0, after: Math.round(num(m.d)) } : at.get(m.id);
    if (!pos || !pos.v.productId) return null;
    const { v, before, after } = pos;
    const k = /** @type {any} */ (lineKind(m)), x = (say && say(m)) || {};
    const p = products.get(v.productId) || {}, c = categories.get(p.categoryId) || {};
    const cost = p.cost != null && p.cost !== '' && num(p.cost) >= 0 ? num(p.cost) : null;
    const meta = { module: module === 'maison' ? 'maison' : 'boutique', type: k.type, before, after, source: k.source };
    if (p.name) meta.product = str(p.name, 80);
    if (p.categoryId) meta.categoryId = str(p.categoryId, 40);
    if (c.name) meta.category = str(c.name, 60);
    const label = variantLabel(v);
    if (label) meta.variant = str(label, 60);
    if (v.size) meta.size = str(v.size, 24);
    if (v.colorLabel) meta.color = str(v.colorLabel, 40);
    if (x.label) meta.refLabel = str(x.label, 60);     // « #1042 », l'autre boutique
    if (x.by) meta.by = str(x.by, 60);                 // qui a compté ; `actor` est qui a validé
    if (x.lossReason) meta.lossReason = str(x.lossReason, 24);
    return {
      id: tag + str(m.id, 64), item: str(v.productId, 80), vid: str(v.id, 80), q: Math.round(num(m.d)) * 1000,
      r: k.reason, c: cost == null ? null : Math.round(cost * 100), u: cost == null ? null : Math.round(cost * 10000),
      t: k.refType, f: str(x.ref || m.ref, 100), n: str(x.note, 500), a: str(x.actor || m.actor, 100),
      o: Math.max(1, Math.round(num(m.at))), m: JSON.stringify(meta),
    };
  }).filter(Boolean);
}

async function insert(env, merchant, rows, now) {
  const seq = env.DB.prepare('INSERT OR IGNORE INTO inventory_sync_sequences (merchant, last_ts) VALUES (?, 0)').bind(merchant);
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    /* Un curseur par ligne, réservés d'un coup : une page de 500 n'en saute aucune. */
    await env.DB.batch([
      seq,
      env.DB.prepare('UPDATE inventory_sync_sequences SET last_ts = MAX(last_ts, ?) + ? WHERE merchant = ?').bind(now, part.length, merchant),
      env.DB.prepare(
        `INSERT OR IGNORE INTO inventory_movements
          (id, merchant, item_id, variant_id, location_id, qty_milli, reason, unit_cost_cents, unit_cost_rate, currency,
           ref_type, ref_id, note, actor, occurred_ts, srv_ts, reversal_of, meta, created_ts)
         SELECT json_extract(j.value, '$.id'), ?, json_extract(j.value, '$.item'), json_extract(j.value, '$.vid'), 'principal',
                json_extract(j.value, '$.q'), json_extract(j.value, '$.r'), json_extract(j.value, '$.c'), json_extract(j.value, '$.u'), 'MAD',
                json_extract(j.value, '$.t'), json_extract(j.value, '$.f'), json_extract(j.value, '$.n'), json_extract(j.value, '$.a'),
                json_extract(j.value, '$.o'), (SELECT last_ts FROM inventory_sync_sequences WHERE merchant = ?) - ? + j.key + 1, '',
                json_extract(j.value, '$.m'), ?
           FROM json_each(?) j`
      ).bind(merchant, merchant, part.length, now, JSON.stringify(part)),
    ]);
  }
}

/* Le numéro lisible (« #1042 ») déjà écrit sur la ligne d'un mouvement : le
 * remboursement d'une commande en ligne, lui, n'en donne que l'identifiant. */
export async function saidLabel(env, merchant, moveId) {
  try {
    const row = await env.DB.prepare('SELECT meta FROM inventory_movements WHERE id = ? AND merchant = ?').bind((await lineTag(merchant)) + str(moveId, 64), merchant).first();
    return str(JSON.parse((row && row.meta) || '{}').refLabel, 60);
  } catch (_) { return ''; }
}

/* Écrit les lignes de `moves` (les mouvements que l'appelant vient de poser dans
 * `data`) et celles, récentes, qui manqueraient encore. Rend le nombre envoyé. */
export async function writeStockLines(env, merchant, data, moves, opts = {}) {
  if (!env || !env.DB || !merchant || !data) return 0;
  const now = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const tag = await lineTag(merchant);
      const mine = new Set((moves || []).map((m) => m && m.id));
      let module = opts.module;
      if (!module) {
        const cfg = await env.DB.prepare('SELECT type FROM merchant_config WHERE merchant = ?').bind(merchant).first();
        module = cfg && cfg.type === 'maison' ? 'maison' : 'boutique';
      }
      const old = (data.moves || []).filter((m) => m && !mine.has(m.id) && lineKind(m)
        && num(m.at) > now - HEAL_MS && num(m.at) < now - SETTLED_MS).slice(-HEAL_MAX);
      let missing = [];
      if (old.length) {
        const got = await env.DB.prepare(
          'SELECT id FROM inventory_movements WHERE id IN (SELECT value FROM json_each(?)) AND merchant = ?'
        ).bind(JSON.stringify(old.map((m) => tag + str(m.id, 64))), merchant).all();
        const have = new Set(((got && got.results) || []).map((r) => String(r.id)));
        missing = old.filter((m) => !have.has(tag + str(m.id, 64)));
      }
      const rows = stockLines(data, moves, { say: opts.say, module, tag, fresh: true }).concat(stockLines(data, missing, { module, tag }));
      if (!rows.length) return 0;
      await insert(env, merchant, rows, now);
      await poke(env, merchant, 'movements');   // la page « Mouvements de stock » ouverte ailleurs relit
      return rows.length;
    } catch (_) { /* une seconde chance, puis le mouvement suivant la rattrape */ }
  }
  return 0;
}
