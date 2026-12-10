/* Le droit « Annuler un plat envoyé » (sales.void-sent), relu au nom de la
 * personne qui annule : le code tapé à la caisse, sinon le serveur de ce
 * téléphone. Il ne comptait qu'à l'écran (revue CodeRabbit du 9 déc. 2026).
 * Droits non activés par le patron : la règle d'avant tient. Ni code ni serveur
 * (caisse appairée seule, session du patron) : rien à relire, la règle du patron
 * (ownerGate) décide comme avant. queue.js le passe aux modules par le ctx, comme
 * ownerApprovals : leurs imports font partie du contrat scellé de la découpe. */
import { json } from '../../auth/_lib.js';
import { decide, permissionDenied } from '../_permissions.js';
import { employeeName } from './_queue-shared.js';

export async function voidSentRefusal(env, merchant, employee, pinActor) {
  const who = pinActor && pinActor.id !== 'owner-approval' && pinActor.name
    ? { name: pinActor.name, role: pinActor.role }
    : (employee && employee.member ? { name: employeeName(employee.member), role: employee.member.role } : null);
  if (!who || !who.name) return null;
  const may = await decide(env, merchant, who, 'sales.void-sent', true);
  if (may.unavailable) return json({ error: 'permissions-unavailable' }, 503);
  return may.ok ? null : permissionDenied('sales.void-sent');
}
