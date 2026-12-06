// POST /api/pin/lock: verrouille, côté serveur, le tableau de bord de CETTE session.
//
// Sur le web, le middleware le fait à chaque chargement de la page. L'app native
// embarque sa page (elle ne passe jamais le middleware) : son tableau de bord le
// demande ici au démarrage, avant d'offrir Face ID ou le pavé
// (assets/dashboard-startup-gate.js). Ne déverrouille jamais rien : rouvrir demande un
// code (/api/pin/verify) ou Face ID au palier d'un code prouvé (/api/pin/face).
//
// Réponse : { ok: true, locked } · locked = false pour un compte sans aucun code
// (rien à verrouiller) ou une base sans la table. 401 sans session de compte.
import { activeAccountSession, json } from '../../auth/_lib.js';
import { lockSession } from '../../auth/_dashboard-lock.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ ok: false, error: 'not-configured' }, 503);
  let sess = null;
  try { sess = await activeAccountSession(request, env); } catch (_) { sess = null; }
  if (!sess || !sess.aid) return json({ ok: false, error: 'unauthorized' }, 401);
  return json({ ok: true, locked: await lockSession(env, sess) }, 200);
}
