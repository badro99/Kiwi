import { poke } from './_live.js';
import { hostsOf } from '../auth/_shared-team.js';

/* Le tableau de bord republie sa configuration à chaque ouverture, presque
 * toujours à l'identique. On n'annonce aux caisses ouvertes que ce qui change
 * pour elles : une boutique neuve, le métier, ou les noms et rôles de l'équipe
 * (jamais les codes, que la caisse ne connaît pas). */
async function roster(env, merchant) {
  try {
    const row = await env.DB.prepare(
      "SELECT group_concat(name || char(9) || role, char(10)) AS p FROM (SELECT name, role FROM staff_pins WHERE merchant = ? ORDER BY name, role)"
    ).bind(merchant).first();
    return String((row && row.p) || '');
  } catch (_) { return ''; }
}

/* À appeler avant d'écrire ; la fonction rendue s'appelle une fois tout écrit. */
export async function watchConfig(env, merchant, body) {
  const pins = Array.isArray(body && body.pins);
  const surely = !!(body && (body.fresh === true || (typeof body.type === 'string' && body.type.trim())));
  const before = pins && !surely ? await roster(env, merchant) : '';
  return async () => {
    const moved = pins && !surely && before !== await roster(env, merchant);
    if (surely || moved) await poke(env, merchant, 'config');
    if (pins && (surely || moved)) for (const host of await hostsOf(env, merchant)) await poke(env, host, 'config');   // un magasin qui montre cette équipe
  };
}
