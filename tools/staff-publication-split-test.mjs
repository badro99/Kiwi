/* Kiwi · staff credential publication left POST /api/config.
 * functions/api/_staff-publication.js now holds the one path that turns a
 * staff code list into till codes, the employee-login roster and the auth
 * revisions. This proves it was moved, not rewritten: rebuilding the original
 * config.js from today's route and module gives the frozen copy byte for byte,
 * the module exports only its contract, and the route reaches staff codes
 * through that one call. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const read = (f) => fs.readFileSync(f, 'utf8');
const original = gunzipSync(fs.readFileSync('tools/fixtures/staff-publication/config.original.js.gz')).toString();
const route = read('functions/api/config.js'), mod = read('functions/api/_staff-publication.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

/* One deliberate change to the route since the move (9 Nov, session tiers): a
 * staff code list is refused below the manager tier, before anything is written.
 * The import and that guard are the only route text the rebuild sets aside;
 * session-tier-test runs the refusal. */
const tierImport = "import { sessionTierAtLeast } from '../auth/_session-tier.js';\n";
const tierGuard = "  /* Les codes de l'équipe ne changent pas depuis un tableau de bord qu'une\n"
  + "   * réceptionniste a déverrouillé (functions/auth/_session-tier.js) : sans ce\n"
  + "   * refus, elle se donnerait un code de patron. Refusé AVANT toute écriture. */\n"
  + "  if (Array.isArray(body && body.pins) && !(await sessionTierAtLeast(request, env, 'manager'))) {\n"
  + "    return json({ error: 'tier', need: 'manager' }, 403);\n  }\n";
ok(route.split(tierImport).length === 2 && route.split(tierGuard).length === 2, 'the tier refusal sits once in the route, with its import');
/* A second one (21 Nov, team permissions): below the owner tier, a code titled
 * like the owner is dropped from the list, so a manager cannot publish one for
 * herself. staff-permissions-test runs it against the real route. */
const ownerGuard = "  /* Un code à intitulé de propriétaire (« Propriétaire », « Direction »…) ouvre\n"
  + "   * le tableau de bord au palier du patron (faceAccessTier). Sous ce palier, une\n"
  + "   * session ne peut ni en créer, ni en renommer, ni en recoder un : ces lignes\n"
  + "   * de la liste sont ignorées, et celles déjà en base restent telles quelles\n"
  + "   * (_staff-publication.js garde les codes propriétaire d'une liste qui n'en a\n"
  + "   * pas). Sinon un gérant se donnerait le palier du patron. */\n"
  + "  if (Array.isArray(body && body.pins) && !(await sessionTierAtLeast(request, env, 'owner'))) {\n"
  + "    body.pins = body.pins.filter((p) => !(p && accountOwnerRole(String(p.role || '').trim().slice(0, 24))));\n  }\n";
/* Since 21 Nov the filtered rows are kept aside for codeHolds (an unchanged
 * owner row is ignored, a new or recoded one refused): one declaration before
 * the guard, one line inside it. */
const ownerKeep = "  let ownerTitled = [];   // les lignes écartées, que codeHolds juge : inchangées, ignorées ; neuves ou recodées, refusées (403)\n";
const ownerKeepLine = "    ownerTitled = body.pins.filter((p) => p && accountOwnerRole(String(p.role || '').trim().slice(0, 24)));\n";
const routeNow = route.replace(ownerKeep, '').replace(ownerKeepLine, '');
ok(route.split(ownerKeep).length === 2 && route.split(ownerKeepLine).length === 2 && routeNow.split(ownerGuard).length === 2, 'the owner-title filter sits once in the route, its rows kept for codeHolds');
/* A third (21 Nov, team permissions): a code that brings a new identity to
 * life outside the owner's session starts with no rights until the owner
 * reviews it (or is refused: a homonym of an owner-titled member, a hold that
 * cannot be written). One import, one line before the publish call, one after it;
 * staff-permissions-test runs it against the real route. */
const holdImport = "import { codeHolds } from './_permissions.js';\n";
const holdBefore = "    const holdCodes = await codeHolds(request, env, merchant, body, ownerTitled); if (holdCodes instanceof Response) return holdCodes; // hors du patron : homonyme d'un propriétaire refusé, identité nouvelle retenue AVANT publication, fermé en cas de doute (_permissions.js)\n";
const holdAfter = "    if (holdCodes) await holdCodes();\n";
ok(route.split(holdImport).length === 2 && route.split(holdBefore).length === 2 && route.split(holdAfter).length === 2, 'the code hold sits once in the route, with its import');
/* A fourth (21 Nov, judge round 6): only the owner's tier may ask to replace
 * the owner rows (the wizard), and only the owner's tier is told which person
 * got a code that was already taken. Two lines before the publish call, three
 * after the hold; a manager's reply stays as it was (staff-permissions-test 9f, 9g). */
const ownerTierBefore = "    const ownerTier = await sessionTierAtLeast(request, env, 'owner');\n"
  + "    body.replaceOwner = body.replaceOwner === true && ownerTier;   // « remplacer le propriétaire » : le patron seul (le wizard)\n";
const redoAfter = "    /* Au patron seul : qui a reçu un code déjà pris (ligne scellée morte). Un\n       gérant reçoit la même réponse, collision ou non (staff-permissions-test 9f). */\n"
  + "    if (ownerTier) { const redo = await codesToRedo(env, merchant); if (redo.length) result.codesToRedo = redo; }\n";
ok(route.split(ownerTierBefore).length === 2 && route.split(redoAfter).length === 2, 'the owner-only replace signal and redo list sit once in the route');
/* A fifth (24 Nov, 39defe751): the operating country, read by the GET answer;
 * nothing of it touches the moved publish code (country-of-operations-test holds it). */
const countryImport = "import { Countries, merchantCountry } from './_country.js';   // pays d'exploitation (owner, 24/11/2026)\n";
const countryRead = "  /* Le pays d'exploitation : devise, TVA/IVA, identifiant fiscal (assets/country-catalog.js). Maroc par défaut. */\n  const country = await merchantCountry(env, merchant);\n";
const countryFields = "    country, countryProfile: Countries.profile(country),\n";
ok([countryImport, countryRead, countryFields].every((s) => routeNow.split(s).length === 2), 'the operating country sits once in the route: import, read, two answer fields');
/* A sixth (26 Nov, audit): an account with no business name claims no store; one
 * line after the account slug, nothing of it touches the moved publish code
 * (account-slug-takeover-test runs it against the real route). */
const blankGuard = "  if (!accSlug) return json({ error: 'business-required' }, 403);   // un compte sans nom ne réclame pas le magasin partagé 'client'\n";
ok(routeNow.split(blankGuard).length === 2, 'the blank-business refusal sits once in the route');
/* A seventh (30 Nov, Mon Kiwi): the owner's subscription contract, read by the
 * GET answer; nothing of it touches the moved publish code
 * (subscription-contract-test runs it against the real route). */
const contractImport = "import { subscriptionContract } from './_subscription-contract.js';\n";
const contractRead = "  /* Le contrat d'abonnement (cycle, échéance, prix convenu) : au propriétaire seulement, jamais à une caisse (_subscription-contract.js). */\n"
  + "  const contract = merchant && ((sessionMerchant && merchant === sessionMerchant) || ownsRequested || operator) ? await subscriptionContract(env, merchant, '', plan) : null;\n";
/* An eighth (1 Dec, 15-day trial): a store born at signup gets its trial
 * (_trial.js), and the GET answer says trial / expired with the days left.
 * Nothing of it touches the moved publish code (trial-lifecycle-test runs it
 * against the real route). */
const trialImport = "import { trialOf, readTrial, moroccoDay, startTrial } from './_trial.js';\n";
const trialLet = "  let trial;\n";
const trialRead = "    /* L'essai de 15 jours (_trial.js) : celui de l'inscription rend le magasin actif puis, échu, « expired » (tableau de bord en lecture seule) ; posé à la main sur un magasin actif, il ne fait que compter. */\n    const tr = cfg ? trialOf(await readTrial(env, merchant), moroccoDay()) : null;\n    if (tr && tr.auto) subscription = tr.expired ? 'expired' : 'trial';\n    if (tr && (tr.auto || (!tr.expired && subscription === 'active'))) trial = { end: tr.end, daysLeft: tr.daysLeft, expired: tr.expired };\n";
const trialBorn = "  /* Une fiche qui naît maintenant reçoit l'essai de 15 jours (_trial.js) ; une fiche existante, jamais. */\n  let bornNow = false;\n  if (wantSeed) { try { bornNow = !(await env.DB.prepare('SELECT 1 AS x FROM merchant_config WHERE merchant = ?').bind(merchant).first()); } catch (_) {} }\n";
const trialStart = "  if (bornNow) await startTrial(env, merchant, sess.aid);\n";
const trialAnswerNow = "subscription: { state: subscription, active: subscription === 'active' || subscription === 'trial', ...(trial && merchant && ((sessionMerchant && merchant === sessionMerchant) || ownsRequested || operator) ? { trial } : {}) } });";
const trialAnswerThen = "subscription: { state: subscription, active: subscription === 'active' } });";
ok([trialImport, trialLet, trialRead, trialBorn, trialStart, trialAnswerNow].every((s) => routeNow.split(s).length === 2), 'the trial sits once in the route: import, read, answer, birth');
/* A ninth (9 Dec, one door for credentials): before anything is published, the
 * route asks functions/api/_access.js whether this session may write the codes
 * of THIS store, the same answer /api/store gives for reading them. One import,
 * one line; access-door-test runs the refusal against the real route. */
const doorImport = "import { codeWriteRefusal } from './_access.js';\n";
const doorGuard = "    const shut = await codeWriteRefusal(request, env, merchant); if (shut) return shut;   // la porte des codes (_access.js) : qui ne lit pas les codes de CETTE boutique ne les publie pas\n";
ok(routeNow.split(doorImport).length === 2 && routeNow.split(doorGuard).length === 2, 'the credential door sits once in the route, with its import');
/* A tenth (9 Dec, query plans): the account roster read (GET /api/config, every
 * till boot) was an OR across staff_pins and merchant_config, which scanned the
 * PIN rows of every store. Now two indexed reads joined by UNION ALL; the second
 * leaves out the store the first already read, so the rows and their order are
 * the same. The rebuild puts the old query back. */
const pinsReadNow = "        /* Deux lectures indexées (idx_pins_merchant, idx_config_account) au lieu\n"
  + "           d'un OR sur deux tables, qui parcourait staff_pins en entier (toutes\n"
  + "           les boutiques) à chaque démarrage de caisse. Mêmes lignes : la seconde\n"
  + "           branche écarte la boutique déjà lue (IS NOT : sûr pour un slug absent). */\n"
  + "        `SELECT name, role FROM (\n"
  + "           SELECT p.name, p.role, p.created_ts FROM staff_pins p WHERE p.merchant = ?2\n"
  + "           UNION ALL\n"
  + "           SELECT p.name, p.role, p.created_ts FROM merchant_config c JOIN staff_pins p ON p.merchant = c.merchant\n"
  + "            WHERE c.account_id = ?1 AND p.merchant IS NOT ?2)\n"
  + "          ORDER BY created_ts`";
const pinsReadThen = "        `SELECT p.name, p.role\n"
  + "           FROM staff_pins p\n"
  + "           LEFT JOIN merchant_config c ON c.merchant = p.merchant\n"
  + "          WHERE c.account_id = ? OR p.merchant = ?\n"
  + "          ORDER BY p.created_ts`";
ok(routeNow.split(pinsReadNow).length === 2, 'the indexed roster read sits once in the route');
/* An eleventh (10 Dec, CodeRabbit): a slug another account reserved at signup
 * (accounts.business_slug) cannot be claimed before that account's first sync.
 * One block; coderabbit-dec9-test runs the refusal against the real route. The
 * rebuild sets it aside. */
const slugReserved = "    /* Pas de fiche (null), mais le slug est celui qu'un AUTRE compte a réservé à\n       son inscription (accounts.business_slug) : il est à lui avant même sa\n       première synchronisation. Le prendre ici l'enfermait dehors de son propre\n       établissement (CodeRabbit, 9 déc. 2026). Base illisible : comme avant. */\n    if (owner === null) {\n      let reserved = null;\n      try {\n        reserved = await env.DB.prepare('SELECT id FROM accounts WHERE business_slug = ? AND id <> ? LIMIT 1')\n          .bind(wanted, sess.aid).first();\n      } catch (_) { reserved = null; }\n      if (reserved && reserved.id) return json({ error: 'merchant-reserved' }, 403);\n    }\n";
ok(routeNow.split(slugReserved).length === 2, 'the signup slug reservation sits once in the route');
/* A twelfth (14 Dec, 26c5dfb65): a new store is born with Réservations off, one
 * key in NEW_STORE_FEATURES (reservations-test holds it). */
const reservationsOff = "  orderpro: false,\n  reservations: false,\n";
ok(routeNow.split(reservationsOff).length === 2, 'the reservations default sits once in the route');
/* A deliberate change (25 Dec, last working day): somebody whose last day is over
 * leaves the till's list by himself, before any dashboard republishes it. One
 * import, one read, one condition; team-former-test runs it on the real route. */
const endedImport = "import { endedStaff } from '../auth/_staff-codes.js';\n";
const endedRead = "      const ended = await endedStaff(env, merchant).catch(() => new Set());   // dernier jour passé : plus dans la liste de la caisse, donc plus de code hors ligne (base muette : un nom de trop, jamais une liste vide)\n";
const endedNow = 'employeeRoleOpensTill(row.role) && !ended.has(row.id));', endedThen = 'employeeRoleOpensTill(row.role));';
ok([endedImport, endedRead, endedNow].every((text) => route.split(text).length === 2), 'the last-day filter sits once in the route, with its import');
/* A deliberate change (25 Dec, Sweet Browse): a shop where God mode turned sharedTeam
 * on also lists the staff of its account's other shops. One import, one line;
 * shared-team-test runs it on the real route, off and on. */
const guestsImport = "import { withGuests } from '../auth/_shared-team.js';\n";
const guestsRead = "      if (features.sharedTeam === true) pins = await withGuests(env, merchant, pins, employeeRoleOpensTill);   // God mode, éteint par défaut\n";
ok([guestsImport, guestsRead].every((text) => route.split(text).length === 2), 'the shared-team list sits once in the route, with its import');
const routeBase = routeNow.replace(guestsImport, '').replace(guestsRead, '').replace(endedImport, '').replace(endedRead, '').replace(endedNow, endedThen).replace(reservationsOff, '  orderpro: false,\n').replace(trialImport, '').replace(trialLet, '').replace(trialRead, '').replace(trialAnswerNow, trialAnswerThen).replace(trialBorn, '').replace(trialStart, '').replace(contractImport, '').replace(contractRead, '').replace('type, plan, contract, pollMode', 'type, plan, pollMode').replace(blankGuard, '').replace(countryImport, '').replace(countryRead, '').replace(countryFields, '').replace(tierImport, '').replace(tierGuard, '').replace(ownerGuard, '').replace(holdImport, '').replace(holdBefore, '').replace(holdAfter, '')
  .replace(ownerTierBefore, '').replace(redoAfter, '')
  /* 7 déc. (Mabs) : l'assistant relancé sur une boutique existante garde l'équipe (_wizard-keeps-team.js). */
  .replace(" import { withExistingTeam } from './_wizard-keeps-team.js';", '')
  /* 9 déc. (la porte des codes) : qui ne lit pas les codes de cette boutique ne les publie pas (_access.js, access-door-test). */
  .replace(pinsReadNow, pinsReadThen)
  .replace(slugReserved, '')
  /* 23 déc. 2026 : la configuration changée s'annonce aux caisses ouvertes (_live.js). */
  .replace("import { watchConfig } from './_config-moved.js';\n", '').replace('  const announce = await watchConfig(env, merchant, body);\n', '').replace(/  await announce\(\);[^\n]*\n/, '')
  .replace(doorImport, '').replace(doorGuard, '').replace("    if (body.fresh === true && !bornNow) { const full = await withExistingTeam(env, merchant, body.pins); if (!full) return json({ error: 'staff-unavailable' }, 503); body.pins = full; }   // assistant relancé : l'équipe garde ses codes (Mabs, 7 déc.)\n", '');

/* The function body, moved two spaces left, with `result` its own local. */
/* 24 Nov (security review): a fourth parameter, opts, that only the console passes; keepRowIds never comes from a request body. */
const head = 'export async function publishStaffCredentials(env, merchant, body, opts = {}) {\n  const result = {};\n';
const tail = '\n  return result;\n}\n';
const fnAt = mod.indexOf(head);
ok(fnAt > 0 && mod.endsWith(tail), 'module has one exported publish function');
/* One deliberate change since the move (wave 11): a code shared by two people
 * is refused before anything is written, instead of the second one being
 * skipped silently. Those two lines are the only text the rebuild sets aside;
 * team-roster-cap-test runs the refusal. */
const sharedGuard = "  const sharedCode = sharedCodeHolders(body.pins);\n"
  + "  if (sharedCode.length) return json({ error: 'duplicate-staff-code', members: sharedCode }, 409);\n";
const moved = mod.slice(fnAt + head.length, mod.length - tail.length);
ok(moved.split(sharedGuard).length === 2, 'the shared-code refusal sits once in the publish function');
/* A deliberate change (21 Nov, team permissions): an unchanged code keeps its
 * id across a publication, so a dashboard session opened with it keeps its name.
 * One call before the batch and the id expression are set aside;
 * staff-permissions-test runs it. */
const keepCall = "  await keepUnchangedIds(env, merchant, clean);\n";
const keepBindNow = ".bind(p.keepId || 'pin-' + crypto.randomUUID(), merchant,";
const keepBindThen = ".bind('pin-' + crypto.randomUUID(), merchant,";
ok(moved.split(keepCall).length === 2 && mod.split(keepBindNow).length === 2 && mod.includes('async function keepUnchangedIds(env, merchant, clean) {'), 'unchanged codes keep their id, once');
/* Two more (21 Nov, judge round 5): owner rows are kept by NAME, so a team
 * list with a « Direction » employee no longer deletes the owner's code; and a
 * team row is always written (a code already taken gets a dead seal in SQL),
 * so a collision with the owner's code looks like any other row. Each new
 * call stands where the old block stood; staff-permissions-test runs both. */
const ownerKeepNow = "  const keepIds = await ownerRowsToKeep(env, merchant, tillPins, body.replaceOwner);\n  if (keepIds === null) return json({ error: 'staff-unavailable' }, 503);\n";
const ownerKeepThen = "  const incomingHasOwner = tillPins.some((p) => accountOwnerRole(p.role));\n  const keepIds = [];\n  if (!incomingHasOwner) {\n    try {\n      const existing = await env.DB.prepare(\n        'SELECT id, role FROM staff_pins WHERE merchant = ?'\n      ).bind(merchant).all();\n      await sealMerchantStaff(env, merchant);\n      for (const row of existing.results || []) {\n        if (accountOwnerRole(row.role)) keepIds.push(String(row.id));\n      }\n    } catch (_) { return json({ error: 'staff-unavailable' }, 503); }\n  }\n";
const insertNow = "      stmts.push(insertStaffRow(env, merchant, p, base + i));";
const insertThen = "      stmts.push(env.DB.prepare(\n        'INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) SELECT ?,?,?,?,?,? '\n        + 'WHERE NOT EXISTS (SELECT 1 FROM staff_pins WHERE merchant = ? AND pin IN (' + p.candidates.map(() => '?').join(',') + '))'\n      ).bind(p.keepId || 'pin-' + crypto.randomUUID(), merchant, p.storedCode, p.name, p.role, base + i, merchant, ...p.candidates));";
ok(moved.split(ownerKeepNow).length === 2 && moved.split(insertNow).length === 2
  && mod.includes('async function ownerRowsToKeep(env, merchant, tillPins, replaceOwner) {') && mod.includes('function insertStaffRow(env, merchant, p, ts) {'), 'owner rows kept by name, team rows always written, once each');
/* A deliberate change (24 Nov, console code change): the console that changes ONE
 * code passes keepRowIds so the codes typed in the console survive the republication.
 * Those two lines are set aside; admin-pin-change-test runs it. */
const keepRowsNow = "  /* La console qui change UN code (admin/_pin-change.js) garde aussi les lignes saisies en console, que l'\u00e9quipe ne conna\u00eet pas. */\n  if (Array.isArray(opts.keepRowIds)) for (const id of opts.keepRowIds.slice(0, MAX_ROSTER)) if (id && !keepIds.includes(String(id))) keepIds.push(String(id));   // jamais du corps : config.js et roster.js passent celui de la requ\u00eate\n";
/* Same day: the owner-code collision subquery reads only this merchant's kept rows. */
const keepScopeNow = "+ 'AND EXISTS (SELECT 1 FROM staff_pins k WHERE k.merchant = ? AND k.id IN (' + keepMarks + ') AND k.pin = staff_pins.pin)'\n      ).bind(merchant, ...keepIds, merchant, ...keepIds));";
const keepScopeThen = "+ 'AND EXISTS (SELECT 1 FROM staff_pins k WHERE k.id IN (' + keepMarks + ') AND k.pin = staff_pins.pin)'\n      ).bind(merchant, ...keepIds, ...keepIds));";
ok(moved.split(keepScopeNow).length === 2, 'kept-row collision scoped to the merchant, once');
ok(moved.split(keepRowsNow).length === 2, 'console rows kept on a one-code change, once');
/* A type note (9 Dec, null-safety): the previous employee-access document is
 * declared as a list of stored members, so a member read from it is not `never`.
 * A comment only; the rebuild sets it aside. */
const accessTypeNote = "    /** @type {{ members: import('../../types/tenant').StoredTeamMember[] }} */\n";
ok(moved.split(accessTypeNote).length === 2, 'the employee-access type note sits once in the publish function');
/* A deliberate change (25 Dec, last working day): whoever is no longer in the team
 * gets no code back, whichever device publishes, and the dashboards that code
 * opened close in the same batch (_team-doors.js › dropLeavers, _dashboard-lock.js
 * › lockStaff). Two lines before the ids, one in the batch; team-former-test runs
 * them on the real route. */
const leftNow = "  const left = await dropLeavers(env, merchant, clean);   // qui n'est plus de l'équipe n'a plus de code, quel que soit l'appareil qui publie (_team-doors.js)\n  if (left === null) return json({ error: 'staff-unavailable' }, 503);\n";
const leftLock = "    if (left.length) stmts.push(lockStaff(env, left, base));\n";
ok([leftNow, leftLock].every((text) => moved.split(text).length === 2)
  && mod.includes("import { dropLeavers } from './_team-doors.js';\nimport { lockStaff } from '../auth/_dashboard-lock.js';\n"), 'who has left gets no code back, once');
const inner = moved.replace(leftNow, '').replace(leftLock, '').replace(accessTypeNote, '').replace(keepScopeNow, keepScopeThen).replace(sharedGuard, '').replace(keepRowsNow, '').replace(keepCall, '').replace(ownerKeepNow, ownerKeepThen).replace(insertNow, insertThen.replace(keepBindNow, keepBindThen));
/* A deliberate change since the move (21 Nov): accountOwnerRole reads the one
 * shared table of owner titles (assets/permissions-catalog.js), so publish,
 * route filter and permission evaluator agree. The rebuild puts the old body
 * back; staff-permissions-test holds the agreement on a table of variants. */
const ownerRoleNow = "function accountOwnerRole(value) {\n  return Catalog.ownerTitle(value);   // les intitulés propriétaire, la liste unique du palier et des droits (assets/permissions-catalog.js)\n}\n";
const ownerRoleThen = "function accountOwnerRole(value) {\n  let role = String(value || '').trim().toLowerCase();\n"
  + "  try { role = role.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); } catch (_) {}\n"
  + "  return new Set(['owner', 'proprietaire', 'direction', 'patron']).has(role);\n}\n";
ok(mod.split(ownerRoleNow).length === 2 && mod.startsWith("import Catalog from '../../assets/permissions-catalog.js';\n"), 'the owner-title test reads the shared catalog, once');
const helpers = mod.replace(ownerRoleNow, ownerRoleThen).slice(mod.replace(ownerRoleNow, ownerRoleThen).indexOf('const VALID_PIN'),
  mod.replace(ownerRoleNow, ownerRoleThen).indexOf('\n}\n', mod.replace(ownerRoleNow, ownerRoleThen).indexOf('function accountOwnerRole(')) + 3);

const call = "  if (Array.isArray(body && body.pins)) {\n    const published = await publishStaffCredentials(env, merchant, body);\n"
  + "    if (published instanceof Response) return published;\n    Object.assign(result, published);\n  }";
ok(routeBase.split(call).length === 2, 'the route publishes staff codes through exactly one call');
let rebuilt = routeBase.replace(call, () => '  if (Array.isArray(body && body.pins)) {\n'
  + inner.split('\n').map((l) => (l ? '  ' + l : l)).join('\n') + '\n  }');
rebuilt = rebuilt.replace("import { publishStaffCredentials, accountOwnerRole, codesToRedo } from './_staff-publication.js';\n",
  "import { authFingerprint, authSentinel, planEmployeeAuth, writeEmployeeAuth, authMoved } from './_employee-auth.js';\n\n" + helpers);
rebuilt = rebuilt.replace('  json, activeAccountSession, slugMerchant, accountSlug, isOperator, isTillFor,',
  '  json, activeAccountSession, slugMerchant, accountSlug, teamRemovedIds, isOperator, isTillFor,');
ok(rebuilt === original, 'route + module rebuild the original config.js byte for byte');

/* Contract: the module exports the publish function and the owner-role test, nothing else. */
const exported = [...mod.matchAll(/^export (?:async )?(?:function|const) (\w+)|^export \{ ([^}]+) \}/gm)].map((m) => (m[1] || m[2]).trim()).sort();
ok(JSON.stringify(exported) === JSON.stringify(['accountOwnerRole', 'codesToRedo', 'publishStaffCredentials']), 'module exports only its contract: ' + exported.join(', '));
const teamUses = [...mod.matchAll(/teamRow(?:\.\w+)?/g)].map((m) => m[0]).sort().join(',');
ok((mod.match(/feature = 'team'/g) || []).length === 1 && teamUses === 'teamRow,teamRow,teamRow.data,teamRow.data'
  && /removedIds = teamRemovedIds\(JSON\.parse\(teamRow\.data\)\)/.test(mod), 'the team document is read once, for its tombstones only: ' + teamUses);
ok(!/teamRemovedIds|_employee-auth|planEmployeeAuth|staff_pins \(id/.test(route), 'the route no longer writes staff codes or auth revisions itself');
console.log(`✓ staff publication split: ${n} checks (byte-exact rebuild of config.js, one call site, exported contract, route no longer writes codes)`);
