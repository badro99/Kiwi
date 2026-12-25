import { DateTimeFormat } from '../_zone-law.js';
// /api/order — the PUBLIC half of the order relay (a customer's phone).
//
//   POST { merchant, mode, table, session?, ref?, lines:[{id,qty,options,note}] }
//                                                → { ok, id, number, total, lines }
//   GET  ?merchant=slug&id=ord-…                 → { ok, status, number }
//
// This is the one write a device with no account is allowed to make, so it is
// deliberately narrow. Compare with queue.js, which does the reading and the
// deciding and is staff-gated behind the normal site gate.
//
// ── Why this is public ───────────────────────────────────────────────────────
// The guest tapped an NFC tag; they have no session and no passcode. The gate
// (functions/_middleware.js) carves out this EXACT path — not the /api/order/
// prefix, so /api/order/queue stays protected. The capability is the merchant
// slug in the tag's URL, the same model as /api/pair/redeem's 6-digit code.
//
// ── What a stranger with a slug can and cannot do ────────────────────────────
// CAN: place an order at that store WHILE THE COUNTER IS OPEN (a stranger can
//      also walk in and order), and read back the status of an order ID they
//      were given.
// CANNOT: list orders, see anyone else's order, see totals or items for an ID
//      they don't hold, accept anything, touch another merchant, or — and this
//      is new — decide what anything costs.
// The GET therefore returns ONLY { status, number } — never lines or totals.
//
// ── Les trois choses que ce fichier a cessé de croire ────────────────────────
// 1. LE PRIX. Le téléphone envoyait `total` et chaque `unitPrice`, et on les
//    écrivait tels quels : une requête modifiée créait une commande à 1 MAD
//    pour un plat à 250, sous le nom qu'on voulait, et le ticket cuisine
//    sortait avec le faux prix. Maintenant le téléphone n'envoie que des
//    identifiants et des quantités ; le prix vient de la carte publiée par le
//    commerçant (priceOrder dans _lib.js), et son total à lui n'est plus qu'un
//    commentaire qu'on compare.
// 2. LE MOMENT. Rien n'empêchait de commander à trois heures du matin depuis
//    chez soi. La commande exige désormais que le COMPTOIR ait donné signe de
//    vie il y a moins de cinq minutes (deskOpen) : commerce fermé, caisse
//    éteinte, plus de commande.
// 3. L'UNICITÉ. Un double-tap ou un réseau qui repasse créait deux tickets avec
//    deux numéros. Le téléphone joint maintenant une clé (`ref`) et un renvoi
//    rejoue la même commande au lieu d'en fabriquer une seconde.

import { readGuestDoc } from './guest.js';
import { iftarAt } from './_guest.js';
import { json } from '../../auth/_lib.js';
import { merchantZone } from '../_business-day.js';
import { storeSubscriptionPending } from '../_private.js';
import { clientAddress, sourceKeys } from '../_net-source.js';
import { spendBudget } from '../_rate-budget.js';
import { uniqueLineIds } from './_line-ids.js';
import { poke } from '../_live.js';
import {
  startOfDay, nextOrderNumber, orderProEnabled, normTable, priceOrder, deskOpen, hoursClosed, SESSION_ID,
  floorPlanTables, servedTables, planTableKey,
} from './_lib.js';

const MAX_LINES = 60;              // one order, generously
const MAX_TOTAL = 200000;          // 200 000 MAD — a sanity ceiling, not a rule
const MAX_PENDING = 60;            // per merchant: a queue no staff could ever work through
const MAX_PENDING_PER_TABLE = 8;   // per table/session: three times a normal service
const MAX_PENDING_OFF_PLAN = 8;
const FTOUR_MIN_LEAD_MS = 2 * 60 * 1000;    // à deux minutes du ftour, on sert tout de suite
const FTOUR_MAX_LEAD_MS = 8 * 3600 * 1000;  // pas une commande du matin pour le soir    // all tables the floor plan does not know, together
const MIN_SERVED_TABLES = 5;       // without a plan, the tables served before the budget applies
const ORDER_ID = /^ord-[a-z0-9-]{6,48}$/;
/* Par SOURCE réseau, mais seulement quand la file se remplit : voir plus bas. */
const SOURCE_PRESSURE = MAX_PENDING / 2;
const SOURCE_WINDOW_MS = 10 * 60 * 1000;
const SOURCE_BUDGET = 10;          // une adresse (IPv6 : son /64) par fenêtre
const SOURCE_WIDE_BUDGET = 30;     // un réseau (IPv4 /24, IPv6 /48) par fenêtre

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'not-configured' }, 503);

  let b;
  try { b = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const merchant = String((b && b.merchant) || '').trim().toLowerCase().slice(0, 64);
  if (!merchant) return json({ error: 'merchant-required' }, 400);
  if (await storeSubscriptionPending(env, merchant)) return json({ error: 'subscription-required' }, 402);
  if (!(await orderProEnabled(env, merchant))) return json({ error: 'orderpro-off' }, 403);

  /* Verrou d'ouverture. Il s'applique aussi à kiwi-order.html (le QR), qui ne
   * connaît pas les sessions : c'est la seule protection qui couvre les deux
   * pages, et elle ne coûte rien au client attablé pendant le service. */
  if (!(await deskOpen(env, merchant))) return json({ error: 'service-closed' }, 409);
  /* Et le commerce est-il ouvert d'après ses horaires publiés ? La page le
     vérifie avant d'envoyer ; une requête qui n'est pas passée par elle aussi. */
  if (await hoursClosed(env, merchant)) return json({ error: 'service-closed', reason: 'hours' }, 409);

  const mode = b.mode === 'takeout' ? 'takeout' : 'table';
  const table = mode === 'table' ? normTable(b.table) : '';
  if (mode === 'table' && !table) return json({ error: 'table-required' }, 400);

  /* Toute commande à table appartient à une visite révocable. Sans session,
   * un ancien QR pouvait continuer à commander après l'encaissement et ouvrir
   * une nouvelle dette sur la table libérée. Le retrait reste sans session. */
  const sessionId = String((b && b.session) || '').trim();
  if (mode === 'table' && !sessionId) return json({ error: 'session-required' }, 409);
  let session = null;
  if (sessionId) {
    if (!SESSION_ID.test(sessionId)) return json({ error: 'bad-session' }, 400);
    try {
      session = await env.DB.prepare(
        `SELECT id, status, table_no, mode FROM table_sessions WHERE id = ? AND merchant = ?`
      ).bind(sessionId, merchant).first();
    } catch (_) { session = null; }
    if (!session || session.status !== 'open') return json({ error: 'session-closed' }, 409);
    /* La garde ne s'armait QUE pour une session de table : une session « à
     * emporter » sautait le contrôle et pouvait donc porter une commande
     * déclarée sur une table. Le règlement, lui, ne rattrape que les commandes
     * d'une session de table ouverte ou celles sans session du tout
     * (sale.js › UPDATE orders … WHERE session_id IN (…) OR session_id IS NULL) :
     * le ticket partait en cuisine, était servi, et paid_ts restait vide pour
     * toujours. Le mode de la commande doit désormais correspondre à celui de
     * sa session, et la table avec, quand c'en est une. */
    if (session.mode !== mode) {
      return json({ error: 'session-mode-mismatch' }, 409);
    }
    if (session.mode === 'table' && normTable(session.table_no) !== table) {
      return json({ error: 'session-table-mismatch' }, 409);
    }
  }

  const rawLines = Array.isArray(b.lines) ? uniqueLineIds(b.lines) : [];   // un uid par ligne : deux plats ne fusionnent plus à la caisse (_line-ids.js)
  if (!rawLines.length) return json({ error: 'empty-order' }, 400);
  if (rawLines.length > MAX_LINES) return json({ error: 'too-many-lines' }, 400);

  /* Le prix est décidé ici, contre la carte publiée. Un identifiant inconnu ou
   * un plat marqué épuisé fait échouer la commande AVEC la raison : le
   * téléphone peut alors retirer la ligne et redemander, plutôt que de laisser
   * partir en cuisine un plat qui n'existe plus. */
  /* Une quantité est un entier de 1 à 99. Zéro ou négatif devenait 1 en
   * silence, 2,5 devenait 3 et un milliard 99 : une commande qui ne disait
   * pas ce que le client avait demandé. Le téléphone n'envoie jamais ça ; on
   * refuse au lieu de deviner. */
  if (rawLines.some((l) => {
    const q = Number(l && l.qty);
    return !Number.isInteger(q) || q < 1 || q > 99;
  })) return json({ error: 'bad-qty' }, 400);

  const priced = await priceOrder(env, merchant, rawLines, { publicCaller: true });
  /* Order Pro allumé, mais aucun catalogue lisible en face (rien de publié, ou
   * une lecture qui a échoué). On refuse, et on le dit : le commerçant publie
   * sa carte et tout repart. L'ancien comportement — accepter en reprenant les
   * prix du téléphone — transformait une erreur de configuration réparable en
   * trente secondes en une commande où l'inconnu fixait le prix. */
  if (priced.noCatalogue) return json({ error: 'menu-not-published' }, 409);
  if (priced.archived.length) return json({ error: 'archived', archived: priced.archived }, 409);
  if (priced.formulaOnly.length) return json({ error: 'formula_only', formulaOnly: priced.formulaOnly }, 409);
  const unknown = (priced.unknown || []).filter(Boolean);
  const unavailable = (priced.unavailable || []).filter(Boolean);
  const invalidOptions = (priced.invalidOptions || []).filter(Boolean);
  if (unknown.length || unavailable.length || invalidOptions.length) {
    return json({
      error: 'menu-changed',
      unknown,
      unavailable,
      invalidOptions,
    }, 409);
  }
  if (!priced.lines.length) return json({ error: 'empty-order' }, 400);
  const total = priced.total;
  if (total <= 0 || total > MAX_TOTAL) return json({ error: 'bad-total' }, 400);

  const now = Date.now();
  const zone = await merchantZone(env, merchant);
  const today = startOfDay(now, zone);

  /* Ramadan : « servir au ftour ». Le client commande avant l'heure, la
   * cuisine doit le savoir sans qu'un écran de plus ait à l'apprendre :
   * l'heure part dans la note de chaque ligne, que la caisse, la cuisine, le
   * bon papier et l'app serveur affichent déjà. Seulement quand le mode est
   * allumé, et seulement si le ftour est encore à venir aujourd'hui. */
  let ftour = null;
  if (b && b.ftour === true) {
    const guest = await readGuestDoc(env, merchant);
    const iftar = guest.ramadan.on ? iftarAt(guest.ramadan, now, zone).today : null;
    if (!iftar || iftar - now < FTOUR_MIN_LEAD_MS || iftar - now > FTOUR_MAX_LEAD_MS) {
      return json({ error: 'ftour-unavailable' }, 409);
    }
    ftour = iftar;
    const hhmm = new DateTimeFormat('fr-FR', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(iftar));
    priced.lines.forEach((l) => {
      l.note = ('Pour le ftour · ' + hhmm + (l.note ? ' · ' + l.note : '')).slice(0, 200);
    });
  }

  /* Idempotence. Le téléphone tire une clé par commande ; un renvoi (double
   * tap, réseau qui repasse, onglet rechargé) doit retrouver SA commande, pas
   * en créer une deuxième avec un deuxième numéro. */
  const clientRef = String((b && b.ref) || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || null;
  if (clientRef) {
    try {
      const dup = await env.DB.prepare(
        `SELECT id, number, total, lines FROM orders WHERE merchant = ? AND client_ref = ?`
      ).bind(merchant, clientRef).first();
      if (dup) {
        return json({ ok: true, id: dup.id, number: dup.number, total: dup.total,
                      lines: (() => { try { const v = JSON.parse(dup.lines); return Array.isArray(v) ? v : []; } catch (_) { return []; } })(), replayed: true });
      }
    } catch (_) { return json({ error: 'idempotency-unavailable' }, 503); }
  }

  /* Le prix vient de la carte, jamais du téléphone. Mais le client a dit oui au
   * total qu'il LISAIT : si le nôtre est plus haut (prix changé au bureau il y a
   * dix secondes, offre finie à 19 h), rien ne part, le téléphone montre le
   * nouveau total et le client renvoie s'il est d'accord. Plus bas, c'est pour
   * lui, la commande passe. Un téléphone qui ne dit rien passe comme avant. */
  const shown = Number(b && b.shown);
  if (shown > 0 && Math.round(total * 100) > Math.round(shown * 100)) return json({ error: 'price-changed', total }, 409);

  /* Une file que personne ne pourrait écouler est une attaque, pas un coup de
   * feu. Bornée AU JOUR : le compte portait sur toute l'histoire de la table,
   * si bien que soixante commandes jamais traitées la semaine dernière
   * condamnaient la boutique à répondre « queue-full » pour toujours. */
  let pendingToday = 0;
  try {
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND status = 'pending' AND created_ts >= ?"
    ).bind(merchant, today).first();
    pendingToday = Number((pending && pending.n) || 0);
    if (pending && pending.n >= MAX_PENDING) return json({ error: 'queue-full' }, 429);
  } catch (_) { /* table not migrated yet → the insert below reports it */ }

  /* ── …et par SOURCE, quand la file se remplit ──────────────────────────────
   * Les plafonds par table et hors plan ne bornent pas le retrait au comptoir :
   * chaque session « à emporter » s'ouvre sans table et reçoit ses propres huit
   * commandes, si bien qu'un script avec le slug remplissait les soixante places
   * du jour et que les vrais convives lisaient « file pleine ».
   * Le plafond par adresse que l'on écartait plus bas reste faux en service
   * normal (toute la salle sort par le wifi du café). Il ne s'applique donc
   * qu'une fois la file à moitié pleine de commandes non acceptées : jusque-là
   * rien ne change pour personne ; au-delà, une même adresse (IPv6 : son /64)
   * ne dépose plus que dix commandes par dix minutes, un même réseau trente.
   * Chaque commande est comptée dès la première, pour que la pression trouve
   * le script déjà au-dessus de son budget. Compteur indisponible : les
   * plafonds ci-dessous jouent seuls, une panne du compteur ne refuse personne. */
  const { narrow: sourceNarrow, wide: sourceWide } = sourceKeys(clientAddress(request));
  for (const [key, budget] of [[sourceNarrow, SOURCE_BUDGET], [sourceWide, SOURCE_WIDE_BUDGET]]) {
    if (!key) continue;
    let spent = null;
    try { spent = await spendBudget(env, merchant, 'order-src:' + key, budget, SOURCE_WINDOW_MS, now); }
    catch (_) { spent = null; }
    if (spent && !spent.ok && pendingToday >= SOURCE_PRESSURE) {
      return json({ error: 'table-queue-full', reason: 'source', retry_after: spent.retryAfter }, 429);
    }
  }

  /* ── …et le même plafond, par TABLE ────────────────────────────────────────
   * Le compte global ci-dessus borne la base, mais il ne protège pas le
   * commerçant : c'est son allocation de la journée, et un script qui connaît le
   * slug (il est dans l'URL de chaque tag NFC, et sur le QR que les clients
   * photographient) la dépense en quelques secondes contre des tables inventées.
   * À partir de la soixante-et-unième, le 429 tombe aussi sur les vrais convives
   * de la 7. Le plafond global était donc le MÉCANISME du déni de service, pas
   * la protection contre lui — et comme le comptoir écoule un ticket par appel
   * quand la boucle en réinjecte sans limite, personne ne pouvait rattraper la
   * file depuis l'intérieur du produit.
   *
   * Pourquoi PAS par adresse IP, que l'on attendrait ici : les clients d'un café
   * sont tous derrière le wifi du café. Une seule adresse publique pour toute la
   * salle — brider par IP aurait bridé le service entier au premier coup de feu,
   * et l'attaquant, lui, change d'adresse. La table (ou la session quand le
   * téléphone en a une) est l'axe qui distingue vraiment un convive d'une
   * boucle : huit commandes NON ENCORE ACCEPTÉES pour une seule table, c'est
   * déjà trois fois un service normal, et le compteur retombe dès que le
   * comptoir accepte.
   *
   * Un retrait au comptoir sans session n'a pas de table : il reste couvert par
   * le seul plafond global, comme avant. */
  const scope = session ? session.id : (table || '');
  if (scope) {
    try {
      const here = session
        ? await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND session_id = ? AND status = 'pending' AND created_ts >= ?"
          ).bind(merchant, session.id, today).first()
        : await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND table_no = ? AND status = 'pending' AND created_ts >= ?"
          ).bind(merchant, table, today).first();
      if (here && here.n >= MAX_PENDING_PER_TABLE) return json({ error: 'table-queue-full' }, 429);
    } catch (_) { /* colonne session_id pas migrée → seul le plafond global joue */ }
  }

  /* …et les tables que le plan de salle ne connaît pas partagent UN budget.
   * Sans ça, le plafond par table se contournait en inventant des tables :
   * huit commandes à « Z0 », huit à « Z1 »… et la file du jour était pleine
   * pour toute la salle (voir floorPlanTables dans _lib.js).
   * Une table que le comptoir a déjà servie est connue elle aussi : c'est la
   * seule défense d'un établissement sans plan, et elle couvre la table que
   * le plan nomme autrement que son tag (servedTables). Sans plan, le budget
   * n'entre en jeu qu'une fois la salle apprise (MIN_SERVED_TABLES) : au
   * premier service d'un restaurant neuf, toutes ses vraies tables sont
   * encore inconnues et se partageraient huit commandes. */
  if (mode === 'table') {
    const plan = await floorPlanTables(env, merchant);
    const served = await servedTables(env, merchant, now);
    const known = new Set([...(plan || []), ...served]);
    if ((plan || served.size >= MIN_SERVED_TABLES) && !known.has(planTableKey(table))) {
      try {
        const rows = await env.DB.prepare(
          "SELECT table_no, COUNT(*) AS n FROM orders WHERE merchant = ? AND mode = 'table' AND status = 'pending' AND created_ts >= ? GROUP BY table_no"
        ).bind(merchant, today).all();
        const offPlan = ((rows && rows.results) || [])
          .filter((r) => !known.has(planTableKey(r.table_no)))
          .reduce((n, r) => n + Number(r.n || 0), 0);
        if (offPlan >= MAX_PENDING_OFF_PLAN) return json({ error: 'table-queue-full', reason: 'off-plan' }, 429);
      } catch (_) { /* lecture impossible → les plafonds ci-dessus jouent seuls */ }
    }
  }

  const id = 'ord-' + now.toString(36) + '-' + crypto.randomUUID().slice(0, 8);
  /* Chaque plat reçoit ici son identité, unique dans tout le restaurant : le
   * téléphone n'en envoie pas. Sans elle, la caisse rangeait les plats par leur
   * rang (retirer le premier donnait sa note au suivant), et deux fois le même
   * plat avec deux notes ne pouvait plus être corrigé (`ambiguous-line`). */
  priced.lines.forEach((l, i) => { if (!l.uid) l.uid = 'g' + id.slice(3) + '-' + i; });
  const linesJson = JSON.stringify(priced.lines);

  /* Le numéro de ticket est attribué DANS l'insertion : un seul énoncé, donc
   * deux téléphones qui commandent la même seconde ne peuvent pas recevoir le
   * même numéro.
   *
   * Deux écritures, une seule idée : les colonnes de session (session_id,
   * menu_rev, priced_ts, client_ref) sont additives, et une base où la
   * migration n'est pas passée fait échouer l'INSERT qui les nomme. Sans ce
   * repli, livrer la session aurait ÉTEINT la commande client partout où le
   * partenaire n'a pas encore migré — casser ce qui marche pour livrer ce qui
   * n'existe pas encore. Même discipline que le SELECT de queue.js. */
  let orderNumber;
  try { orderNumber = await nextOrderNumber(env, merchant, now); }
  catch (_) { return json({ error: 'number-allocation-failed' }, 503); }
  let row = null;
  try {
    row = await env.DB.prepare(
      `INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status,
                           created_ts, updated_ts, session_id, menu_rev, priced_ts, client_ref)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?
       WHERE ? IS NULL OR EXISTS (SELECT 1 FROM table_sessions
         WHERE id = ? AND merchant = ? AND status = 'open' AND mode = ? AND table_no = ?)
       RETURNING number`
    ).bind(
      id, merchant, orderNumber, mode, table, total, linesJson, now, now,
      session ? session.id : null, priced.menuRev, priced.priced ? now : null, clientRef,
      session ? session.id : null, session ? session.id : null, merchant, mode, table
    ).first();
  } catch (_) {
    /* ── Avant de dégrader, vérifier que ce n'est pas l'unicité qui a parlé ───
     * Ce catch attrapait TOUT, y compris la violation de `orders_client_ref`
     * (l'index unique partiel sur (merchant, client_ref)). Or le repli qui
     * suit OMET client_ref : deux envois simultanés de la MÊME clé — le
     * double-tap que cette clé existe précisément pour absorber, ou un réseau
     * qui rejoue — passaient donc tous les deux. Le premier écrivait sa
     * commande, le second se faisait refuser par l'index, tombait ici, et
     * réussissait en seconde chance sans clé : deux tickets, deux numéros,
     * deux fois le même plat en cuisine, et le second détaché de sa session.
     * Le SELECT d'idempotence en tête de fonction ne pouvait rien y faire —
     * il court AVANT l'insertion, donc il ne voit pas la course.
     *
     * On relit donc la clé avant de dégrader. Si elle existe maintenant,
     * c'est que l'autre requête a gagné la course : on rend SA commande,
     * exactement comme un renvoi tardif. Le repli sans colonnes reste réservé
     * à ce pour quoi il a été écrit — une base où la migration n'est pas
     * passée. */
    if (clientRef) {
      try {
        const raced = await env.DB.prepare(
          `SELECT id, number, total, lines FROM orders WHERE merchant = ? AND client_ref = ?`
        ).bind(merchant, clientRef).first();
        if (raced) {
          return json({ ok: true, id: raced.id, number: raced.number, total: raced.total,
                        lines: (() => { try { const v = JSON.parse(raced.lines); return Array.isArray(v) ? v : []; } catch (_) { return []; } })(), replayed: true });
        }
      } catch (_) { return json({ error: 'idempotency-unavailable' }, 503); }
    }
    if (clientRef) return json({ error: 'idempotency-unavailable' }, 503);
    /* A table order must never degrade to the legacy insert because that
     * insert drops session_id and would recreate the revocation bypass. */
    if (mode === 'table') return json({ error: 'session-storage-unavailable' }, 503);
    try {
      row = await env.DB.prepare(
        `INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status,
                             created_ts, updated_ts)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
         RETURNING number`
      ).bind(id, merchant, orderNumber, mode, table, total, linesJson, now, now).first();
    } catch (_) {
      // Public endpoint: do not expose database/schema details to an anonymous
      // phone. The stable code is enough for the UI and support correlation.
      return json({ error: 'write-failed' }, 500);
    }
  }

  if (!row) return json({ error: 'session-closed' }, 409);
  /* La commande sonne au comptoir tout de suite : au calme, la caisse ne relit
   * sa file que toutes les deux minutes (24 déc. 2026). */
  const woke = poke(env, merchant, 'orders');
  if (typeof context.waitUntil === 'function') context.waitUntil(woke); else await woke;
  return json({
    ok: true, id, number: row.number,
    total, lines: priced.lines,
    ...(ftour ? { ftour } : {}),
  });
}

// Status of ONE order the caller already holds the id for. Intentionally the
// thinnest possible answer: no dish name, no price, no other order. `kept` only
// says how many are left under each opaque id this phone was given when it
// ordered: a dish the till took off has to leave the guest's own list, or they
// wait for it. An order from before those ids stays silent about its lines.
function keptLines(raw) {
  let lines = null;
  try { lines = JSON.parse(raw); } catch (_) { /* unreadable → silent */ }
  if (!Array.isArray(lines) || lines.some((l) => !l || !l.uid)) return {};
  return { kept: lines.filter((l) => l.kind !== 'formula-part').map((l) => [String(l.uid), Number(l.qty) || 0]) };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const merchant = (url.searchParams.get('merchant') || '').trim().toLowerCase().slice(0, 64);
  const id = (url.searchParams.get('id') || '').trim();
  if (!merchant || !id) return json({ error: 'bad-request' }, 400);
  if (!ORDER_ID.test(id)) return json({ error: 'bad-request' }, 400);
  if (!env.DB) return json({ error: 'not-configured' }, 503);

  let row = null;
  try {
    // merchant is part of the WHERE, so an id guessed for store A can't be read
    // through store B's slug.
    row = await env.DB.prepare(
      'SELECT status, number, lines FROM orders WHERE id = ? AND merchant = ?'
    ).bind(id, merchant).first();
  } catch (_) { /* table missing → not found */ }

  if (!row) return json({ error: 'not-found' }, 404);
  return json({ ok: true, status: row.status, number: row.number, ...keptLines(row.lines) });
}
