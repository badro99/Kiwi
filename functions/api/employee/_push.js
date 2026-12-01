// Module privé : l'employé active ou coupe les notifications de planning sur SON
// téléphone (owner, 1er déc. 2026). Routé par functions/api/employee.js derrière
// liveEmployee(), qui a déjà vérifié la session et sa révocation.
//
// Qui il est vient de la session (memberFor sur le document team), jamais du
// corps de la requête : un employé ne peut pas recevoir le planning d'un autre.
// Un appareil déjà enregistré pour un autre rôle (le téléphone du patron, la
// caisse) n'est pas repris par une session employé, et « couper » ne touche
// qu'un appareil d'équipe. Envoi : functions/api/push/_planning.js.
//
// Un téléphone d'équipe passe d'un employé à l'autre (le téléphone partagé du
// comptoir) : c'est voulu. Le jeton APNs ne sort que de ce téléphone, par la
// coque iOS ; le présenter prouve qu'on l'a en main. Le serveur ne pousse qu'aux
// membres de l'équipe sauvée et oublie l'appareil de celui qui est parti.
import { json } from '../../auth/_lib.js';

export const EMPLOYEE_PUSH_ACTIONS = Object.freeze({ 'push-register': true, 'push-unregister': true });
const TOKEN_RE = /^[0-9a-fA-F]{32,200}$/;
const LANGS = new Set(['fr', 'en', 'ar']);

export async function handleEmployeePush({ actor, store, body }) {
  if (!actor || !store || !store.env || !store.env.DB || !store.merchant) return json({ error: 'employee-session-required' }, 403);
  const action = String((body && body.action) || '');
  const token = String((body && body.token) || '').trim();
  if (!TOKEN_RE.test(token)) return json({ error: 'invalid-token' }, 400);
  const teamRow = await store.readDoc(store.env, store.merchant, 'team', { members: [] });
  const member = store.memberFor(teamRow && teamRow.data, (actor.identity && actor.identity.pin) || {});
  const memberId = String((member && member.id) || '');
  if (!memberId) return json({ error: 'not-on-team' }, 403);
  const db = store.env.DB, merchant = store.merchant;
  try {
    const existing = await db.prepare('SELECT role, employee_id FROM push_tokens WHERE merchant = ? AND token = ?').bind(merchant, token).first();
    /* Couper : le téléphone d'équipe que l'on tient en main, même s'il était
       encore lié à l'employé d'avant (déconnexion hors ligne sur le téléphone
       partagé). Jamais le téléphone du patron ni la caisse. */
    if (action === 'push-unregister') {
      if (existing && existing.role === 'equipe') await db.prepare("DELETE FROM push_tokens WHERE merchant = ? AND token = ? AND role = 'equipe'").bind(merchant, token).run();
      return json({ ok: true, enabled: false });
    }
    if (existing && existing.role !== 'equipe') return json({ error: 'device-in-use' }, 409);
    const lang = LANGS.has(String((body && body.lang) || '')) ? String(body.lang) : '';
    const now = Date.now();
    await db.prepare(`INSERT INTO push_tokens (merchant, token, role, employee_id, platform, device_id, created_at, updated_at, lang)
      VALUES (?, ?, 'equipe', ?, 'ios', NULL, ?, ?, ?)
      ON CONFLICT(merchant, token) DO UPDATE SET role = 'equipe', employee_id = excluded.employee_id, platform = 'ios', updated_at = excluded.updated_at, lang = excluded.lang`)
      .bind(merchant, token, memberId, now, now, lang).run();
    return json({ ok: true, enabled: true });
  } catch (err) {
    if (String((err && err.message) || '').includes('no such table')) return json({ error: 'push-tokens-unavailable' }, 503);
    return json({ error: 'db-error' }, 500);
  }
}
