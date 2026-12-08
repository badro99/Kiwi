/* LA PORTE DES CODES (one door for credentials, 9 Dec 2026).
 *
 * Qui peut LIRE les codes du personnel, qui peut ÉCRIRE un document qui les
 * porte, et qui peut les PUBLIER (codes de caisse, connexions de l'app employé).
 * Une seule réponse, ici ; chaque route la demande.
 *
 * Pourquoi un seul endroit. L'effacement des codes de Mabs (7 déc. 2026) est venu
 * de deux routes qui ne répondaient pas la même chose : l'une rendait l'équipe
 * SANS les codes (la vue expurgée de /api/store), l'autre acceptait cette liste
 * en retour et écrasait les vrais codes (/api/config › pins). Chaque route avait
 * sa propre règle ; aucune n'était fausse seule, c'est leur écart qui l'était.
 *
 * L'invariant (CLAUDE.md §6) tient ici par construction :
 *     qui ne peut pas lire un secret ne peut pas écrire le document qui le porte.
 * `mayWriteCodes` EST `mayReadCodes` (même fonction), et `holdsDoc` décide à la
 * fois de la lecture entière et de l'écriture d'un document fermé.
 *
 * Qui tient un document fermé d'une boutique :
 *   · la session du compte (pas une caisse appairée, pas un employé : jamais
 *     `allowTill` ni `allowEmployee`), sur une boutique de CE compte,
 *     au palier qui tient les fiches (_store-tier.js › storeEditorTier) ;
 *     pour l'équipe, avec le droit « Gérer l'équipe » jugé sur CETTE boutique
 *     (un gérant de la boutique A ne tient pas l'équipe de la boutique B) ;
 *   · ou un opérateur Kiwi nommé (l'autorité de la console, /api/admin/pins).
 * Tout le reste lit la vue expurgée et n'écrit pas.
 *
 * tools/access-door-test.mjs tient la porte : il énumère chaque fichier sous
 * functions/ qui touche un code ou un document à codes, et prouve que chacun
 * passe par ici (ou figure, avec sa raison, parmi les vérificateurs et
 * primitives internes) ; puis il rejoue la matrice lecture/écriture. */
import { entitledMerchant, isOperator, isSeniorOperator, json } from '../auth/_lib.js';
import { storeEditorTier } from './_store-tier.js';

/* Les documents qui portent un code du personnel. `employee-access` n'est
 * jamais servi ni écrit par /api/store : seul le serveur le tient (miroir
 * de connexion de l'app employé, _staff-publication.js et store.js). */
export const CODE_DOCS = Object.freeze(['team', 'employee-access']);
/* Fermés en entier à qui ne les tient pas (store.js › REDACT). */
export const CLOSED_DOCS = Object.freeze(['team', 'agentactions', 'briefing', 'retention', 'charges', 'recipes']);
/* Écrits par la caisse, mais lus en partie seulement (store.js › PARTIAL). */
export const PARTIAL_DOCS = Object.freeze(['reservations', 'workspaces', 'costs']);

/** Celui-ci tient-il la fiche (lecture entière, écriture), ou ne fait-il que la consulter ? */
export async function holdsDoc(request, env, merchant, feature) {
  if (!merchant) return false;
  try {
    if ((await entitledMerchant(request, env, merchant)) !== merchant) return false;
    /* Opérateur nommé : l'autorité de /api/admin/roster, pas le palier de SA
       session, verrouillée à chaque chargement (Mabs, 7 déc. 2026). */
    if (await isSeniorOperator(request, env)) return true;
    return !!(await storeEditorTier(request, env, feature, merchant));
  } catch (_) { return false; }
}

/** Lire les codes du personnel de CETTE boutique. */
export function mayReadCodes(request, env, merchant) { return holdsDoc(request, env, merchant, 'team'); }
/** Écrire un document qui porte les codes, ou en publier : la même réponse que la lecture. */
export const mayWriteCodes = mayReadCodes;

/* La réponse d'une écriture refusée : la même pour /api/store et /api/config. */
export function codesForbidden(feature = 'team') { return json({ error: 'forbidden-feature', feature }, 403); }

/** null = la publication peut continuer ; sinon la réponse à rendre telle quelle. */
export async function codeWriteRefusal(request, env, merchant) {
  return (await mayWriteCodes(request, env, merchant)) ? null : codesForbidden('team');
}

/* La console (/api/admin/pins, /api/admin/roster, /api/admin/codes/seal) :
 * un opérateur nommé, et une base. `senior` : le geste doit porter un nom au
 * journal (ajout, changement, révélation, publication d'un code). */
export async function operatorCodeDesk(request, env, senior = true) {
  if (!(await isOperator(request, env))) return json({ error: 'forbidden' }, 403);
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  if (senior && !(await isSeniorOperator(request, env))) return json({ error: 'operator-code-required' }, 403);
  return null;
}
