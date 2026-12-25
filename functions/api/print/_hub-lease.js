/* ═══════════════════════════════════════════════════════════════════════════
 * UN SEUL COMPTOIR IMPRIME  (ticket #0066, partie 3)
 *
 * Le « hub d'impression exclusif » n'était exclusif que dans la tête de chaque
 * navigateur : le bail vivait dans le localStorage de l'appareil, et le
 * localStorage d'un iPad ne sait rien de celui de la caisse d'à côté. Deux
 * tills pouvaient donc chacune se croire LE hub, tirer la même commande de la
 * file partagée, et sortir deux fois le même bon en cuisine. Le mot
 * « exclusif » dans l'interface était faux, et personne ne pouvait le voir
 * avant que le papier ne sorte en double.
 *
 * Un bail ne se fusionne pas : il s'arbitre. Ce document passe donc par
 * l'écriture conditionnelle de store_docs (UPDATE … WHERE rev = ?), qui est
 * exactement la primitive qu'il faut : deux caisses qui réclament depuis la
 * même révision, une seule gagne, et la perdante reçoit un 409 qui NOMME
 * l'appareil déjà en place.
 *
 * Quatre règles, et rien de plus :
 *   · un bail vivant appartient à son porteur — personne d'autre ne le prend ;
 *   · un bail expiré est libre, sans geste administratif : un iPad oublié
 *     dans un tiroir ne doit pas priver le comptoir de son imprimante ;
 *   · l'horloge est celle du SERVEUR. Une tablette qui retarde d'une heure
 *     s'attribuerait sinon un bail déjà mort, ou éternel ;
 *   · le rôle va à un appareil qui PEUT imprimer. Browse, décembre 2026 : l'iPad
 *     verrouillé perdait son bail au bout de 90 s, l'ancienne caisse Android le
 *     prenait et le renouvelait toutes les 15 s alors que son pont était mort,
 *     et les commandes des serveurs ne sortaient plus nulle part. Une caisse qui
 *     n'atteint l'imprimante QUE par le pont (via: 'relay') ne prend donc pas le
 *     rôle d'un autre appareil quand aucun pont ne répond, et le rend à qui le
 *     demande si le sien ne répond plus. Une caisse seule garde toujours le rôle,
 *     et une caisse qui ne dit rien (avant le 25 déc. 2026) est crue capable.
 * ═══════════════════════════════════════════════════════════════════════════ */

/* Assez long pour survivre à un onglet en arrière-plan et à un réseau qui
   hoquette, assez court pour qu'une caisse éteinte en plein service libère
   l'imprimante avant la fin du coup de feu. */
import { BRIDGE_ONLINE_MS } from './_relay.js';

export const HUB_LEASE_MS = 90000;

const DEVICE = /^[A-Za-z0-9_:.-]{4,80}$/;

/* Le dernier porteur, bail échu compris. */
function lastHub(doc) {
  const hub = doc && typeof doc === 'object' ? doc.hub : null;
  if (!hub || typeof hub !== 'object') return null;
  return DEVICE.test(String(hub.deviceId || '')) ? hub : null;
}
function liveHub(doc, now) {
  const hub = lastHub(doc);
  return hub && Number(hub.expiresAt || 0) > now ? hub : null;
}

/* L'arbitrage complet : ne demande si un pont répond que lorsque la réponse
   change quelque chose, c'est-à-dire quand deux appareils se disputent le rôle
   et que l'un des deux ne peut imprimer que par un pont. */
export async function arbitrateHubClaim(env, merchant, previous, next, now) {
  const last = lastHub(previous), wanted = next && typeof next === 'object' ? next.hub : null;
  let bridge = true;
  if (last && wanted && last.deviceId !== wanted.deviceId && (wanted.via === 'relay' || last.via === 'relay')) {
    try {
      const seen = await env.DB.prepare('SELECT COUNT(*) AS n FROM print_bridges WHERE merchant = ? AND revoked_ts IS NULL AND last_seen_ts > ?')
        .bind(merchant, now - BRIDGE_ONLINE_MS).first();
      bridge = Number(seen && seen.n) > 0;
    } catch (_) { bridge = true; }   // sans réponse, l'arbitrage d'avant
  }
  return validateHubClaim(previous, next, now, HUB_LEASE_MS, bridge);
}

/* Renvoie { ok: true, value } ou { ok: false, error, status, holder }.
   `bridge` : un pont du commerce répond-il en ce moment ? */
export function validateHubClaim(previous, next, now, lease = HUB_LEASE_MS, bridge = true) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) {
    return { ok: false, error: 'bad-hub-document', status: 422 };
  }
  const held = liveHub(previous, now);
  const wanted = next.hub && typeof next.hub === 'object' ? next.hub : null;

  /* Libérer. Seul le porteur peut rendre le bail : sinon n'importe quelle
     caisse pourrait déloger le comptoir en poussant un document vide. */
  if (!wanted) {
    if (held) return { ok: false, error: 'print-hub-held', status: 409, holder: publicHub(held) };
    return { ok: true, value: { hub: null } };
  }

  const deviceId = String(wanted.deviceId || '');
  if (!DEVICE.test(deviceId)) return { ok: false, error: 'bad-hub-device', status: 422 };
  const last = lastHub(previous), byRelay = wanted.via === 'relay';
  if (!bridge && byRelay && last && last.deviceId !== deviceId) {
    /* L'échéance dit à la caisse quand reposer la question, pas que l'autre est éveillé. */
    return { ok: false, error: 'print-hub-taken', status: 409, why: 'no-bridge',
      holder: { ...publicHub(last), expiresAt: Math.max(Number(last.expiresAt) || 0, now + lease), asleep: !held } };
  }
  const idle = held && !bridge && held.via === 'relay';
  if (held && held.deviceId !== deviceId && !idle) {
    return { ok: false, error: 'print-hub-taken', status: 409, holder: publicHub(held) };
  }

  const name = String(wanted.name || '').slice(0, 60);
  const renewing = !!(held && held.deviceId === deviceId);
  return {
    ok: true,
    value: {
      hub: {
        deviceId,
        name,
        /* La prise d'origine est conservée à travers les renouvellements : c'est
           elle qui permet de dire « cette caisse imprime depuis 14 h 10 ». */
        claimedAt: renewing ? Number(held.claimedAt) || now : now,
        renewedAt: now,
        expiresAt: now + lease,
        ...(byRelay || wanted.via === 'direct' ? { via: wanted.via } : {}),
      },
    },
  };
}

/* Ce qu'on rend à la caisse qui a perdu l'arbitrage : de quoi nommer l'appareil
   en place et dire quand il lâchera prise, rien qui identifie une personne. */
export function publicHub(hub) {
  if (!hub) return null;
  return {
    deviceId: String(hub.deviceId || ''),
    name: String(hub.name || ''),
    claimedAt: Number(hub.claimedAt) || 0,
    expiresAt: Number(hub.expiresAt) || 0,
  };
}
