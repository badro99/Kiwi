// Stock en photos · prévenir le patron sur son téléphone (owner, 19 déc. 2026).
//
// La cloche du tableau de bord montre déjà les commandes fournisseur faites à la caisse ; le
// téléphone doit sonner aussi. Ce module compare le document `procurement` avant et après une
// sauvegarde (functions/api/store.js) et pousse deux évènements, une seule fois chacun :
//   · une commande confiée au patron (`toOwnerAt`) : à lui de l'envoyer au fournisseur ;
//   · une commande partie de la caisse (`sentFrom: 'caisse'`) : pour information.
// Destinataires : les iPhone inscrits dans l'app Kiwi Pro (push_tokens, rôle dashboard : la même
// inscription que le point du matin). Échec doux : sans clé APNs, sans table, sans réseau, la
// sauvegarde n'en sait rien. Un fichier préfixé `_` n'est pas routé. tools/stock-pics-test.mjs.

import { apnsConfigured, sendApnsToTokens } from './_dispatch.js';

const FRESH_MS = 60 * 60 * 1000;   // une copie restaurée ou une caisse longtemps hors ligne ne réveille personne
const list = (v) => (Array.isArray(v) ? v : []);

/* Ce qui vient de se passer entre deux versions du document. */
export function stockOrderEvents(before, after, now = Date.now()) {
  const was = new Map(list(before && before.orders).filter((o) => o && o.id).map((o) => [String(o.id), o]));
  const names = new Map(list(after && after.suppliers).filter((s) => s && s.id).map((s) => [String(s.id), String(s.name || '')]));
  const fresh = (at) => Number(at) > now - FRESH_MS && Number(at) <= now + FRESH_MS;
  const todo = [], sent = [];
  for (const o of list(after && after.orders)) {
    if (!o || !o.id || o.origin !== 'caisse') continue;
    const old = was.get(String(o.id)) || {};
    const row = { id: String(o.id), supplier: (names.get(String(o.supplierId)) || '').slice(0, 60), n: list(o.lines).length, by: String(o.toOwnerBy || o.sentBy || o.by || '').slice(0, 40) };
    if (o.status === 'draft' && fresh(o.toOwnerAt) && !old.toOwnerAt) todo.push(row);
    else if (o.status === 'sent' && o.sentFrom === 'caisse' && fresh(o.sentAt) && (!old.status || old.status === 'draft')) sent.push(row);
  }
  return [...(todo.length ? [{ type: 'todo', rows: todo }] : []), ...(sent.length ? [{ type: 'sent', rows: sent }] : [])];
}

const TEXT = {
  fr: { todo: (n) => (n > 1 ? n + ' commandes fournisseur à envoyer' : 'Commande fournisseur à envoyer'), sent: (n) => (n > 1 ? n + ' commandes envoyées de la caisse' : 'Commande envoyée de la caisse'), items: (n) => n + (n > 1 ? ' articles' : ' article'), by: 'par', none: 'Sans fournisseur', see: 'À voir dans Stock, Commandes.' },
  en: { todo: (n) => (n > 1 ? n + ' supplier orders to send' : 'Supplier order to send'), sent: (n) => (n > 1 ? n + ' orders sent from the till' : 'Order sent from the till'), items: (n) => n + (n > 1 ? ' items' : ' item'), by: 'by', none: 'No supplier', see: 'See Stock, Orders.' },
  ar: { todo: (n) => (n > 1 ? n + ' طلبات موردين للإرسال' : 'طلب مورد للإرسال'), sent: (n) => (n > 1 ? n + ' طلبات أُرسلت من الصندوق' : 'طلب أُرسل من الصندوق'), items: (n) => n + ' مادة', by: 'بواسطة', none: 'بدون مورد', see: 'في المخزون، الطلبات.' },
};
export function stockOrderMessage(ev, lang) {
  const w = TEXT[lang] || TEXT.fr, rows = list(ev && ev.rows);
  const what = rows.slice(0, 3).map((r) => (r.supplier || w.none) + ' (' + w.items(r.n) + ')').join(', ') + (rows.length > 3 ? ' +' + (rows.length - 3) : '');
  const by = rows[0] && rows[0].by ? ' ' + w.by + ' ' + rows[0].by : '';
  return { title: w[ev.type](rows.length), body: what + by + '. ' + w.see, data: { kiwi: { kind: 'stock-order', nav: 'stock-orders' } } };
}

/* Envoie. Ne lève jamais : la commande est déjà enregistrée. */
export async function stockOrderPushes(env, merchant, before, after, now = Date.now()) {
  try {
    const events = stockOrderEvents(before, after, now);
    if (!events.length) return { ok: true, sent: 0 };
    if (!apnsConfigured(env)) return { ok: true, sent: 0, skipped: 'gateway-unconfigured' };
    const to = (await env.DB.prepare("SELECT token, lang FROM push_tokens WHERE merchant = ? AND role = 'dashboard' AND platform = 'ios'").bind(merchant).all()).results || [];
    let sent = 0;
    if (to.length) for (const ev of events) sent += (await sendApnsToTokens(env, merchant, to, (d) => stockOrderMessage(ev, String(d.lang || '')))).sent;
    return { ok: true, sent };
  } catch (_) { return { ok: false, sent: 0 }; }
}
