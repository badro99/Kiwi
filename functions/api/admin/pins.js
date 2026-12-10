import { hashStaffCode, pinHashes } from '../../auth/_staff-codes.js';
// /api/admin/pins — staff PIN management per merchant. Operator-gated.
//
//   GET    ?merchant=slug            → { pins: [{id,name,role}] }
//   POST   {merchant,pin,name,role}  → add (4-digit, unique per merchant)
//          + replaceOwner:true, for an owner-titled role only: the new owner
//          code REPLACES the merchant's other owner rows, in the same batch,
//          only if it was written (a patron who changed name and code after a
//          leak does not keep the old code alive). Each removed row is journaled.
//   DELETE ?id=pin-…  (or {id})      → remove one
//
// Staff codes are credentials. Operators manage replacements without reading codes.

import { json, limitReserve, limitRelease, operatorActor } from '../../auth/_lib.js';
import { operatorCodeDesk } from '../_access.js';
import Catalog from '../../../assets/permissions-catalog.js';
import { changeCode, revealCodes } from './_pin-change.js';   // voir et changer un code de salarié (owner, 24/11/2026)

/* Le journal d'un geste sur un code d'équipe. Il nomme l'opérateur (session
 * opérateur, jamais un code), l'établissement, le geste et l'heure ; il ne porte
 * JAMAIS le code lui-même : `next` reçoit le nom de la personne, `detail` l'id
 * de la ligne et le rôle. Le relevé part dans le MÊME batch D1 que l'écriture :
 * un code créé sans trace, ou une trace sans code, n'existe pas. */
const AUDIT_INSERT = `INSERT INTO account_audit (account_id, merchant, action, prev, next, reason, actor, actor_id, detail, ts)`;

const VALID_PIN = /^\d{4}$/;

/* « Ce PIN existe déjà » est un oracle : un opérateur qui l'essaie sur les
 * 10 000 codes apprend ceux d'un commerçant sans jamais les lire, contre la règle
 * « gérer sans lire les codes ». Le refus reste (deux salariés sur un même code
 * rendraient la caisse ambiguë), mais chaque refus est compté contre l'opérateur
 * qui l'obtient (le limiteur commun, 8 par quart d'heure) et laissé au journal,
 * sans le code. Un opérateur qui tombe sur un doublon par hasard n'en voit
 * jamais la limite. */
const DUPE_SCOPE = 'pin-dupe';
/* Une création réussie répond aussi à la question « ce code était-il libre ? ».
 * Toute tentative d'ajout compte donc, pour cet opérateur et cet établissement,
 * au même limiteur : huit par quart d'heure suffisent à saisir une équipe depuis
 * la console (le propriétaire, lui, passe par le tableau de bord), et sonder les
 * 10 000 codes prendrait des semaines, chaque essai laissé au journal. */
const CREATE_SCOPE = 'pin-create';

/* La console des codes : la porte (functions/api/_access.js › operatorCodeDesk). */
function guard(context, senior) { return operatorCodeDesk(context.request, context.env, senior); }

export async function onRequestGet(context) {
  const bad = await guard(context, false); if (bad) return bad;
  const url = new URL(context.request.url);
  const merchant = (url.searchParams.get('merchant') || '').trim();
  if (!merchant) return json({ error: 'merchant-required' }, 400);
  if (url.searchParams.get('reveal') === '1') {
    const senior = await guard(context, true); if (senior) return senior;   // révéler un code : un geste nommé
    const all = await context.env.DB.prepare('SELECT id, name, role, pin FROM staff_pins WHERE merchant = ? ORDER BY created_ts').bind(merchant).all();
    const pins = await revealCodes(context.env, merchant, all.results || []);
    const actor = await operatorActor(context.request, context.env);
    try {
      await context.env.DB.prepare(`${AUDIT_INSERT} VALUES ('', ?, 'staff-pin-reveal', '', '', '', ?, ?, ?, ?)`)
        .bind(merchant, actor.label, actor.id, JSON.stringify({ shown: pins.filter((p) => p.code).length }), Date.now()).run();
    } catch (_) { return json({ error: 'pin-storage-unavailable' }, 503); }   // pas de code montré sans sa trace
    return json({ pins });
  }
  const rows = await context.env.DB.prepare(
    `SELECT id, name, role FROM staff_pins WHERE merchant = ? ORDER BY created_ts`
  ).bind(merchant).all();
  return json({ pins: rows.results || [] });
}

export async function onRequestPatch(context) {
  const bad = await guard(context, true); if (bad) return bad;
  return changeCode(context.request, context.env);
}

export async function onRequestPost(context) {
  const bad = await guard(context, true); if (bad) return bad;
  let body;
  try { body = await context.request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = (body.merchant || '').toString().trim();
  const pin = (body.pin || '').toString().trim();
  const name = (body.name || '').toString().trim().slice(0, 60);
  const role = (body.role || '').toString().trim().slice(0, 24) || 'serveur';
  if (!merchant) return json({ error: 'merchant-required' }, 400);
  if (!VALID_PIN.test(pin)) return json({ error: 'bad-pin' }, 400);

  const storedPin = await hashStaffCode(context.env, merchant, pin);
  const candidates = [...await pinHashes(context.env, merchant, pin), pin];
  const id = 'pin-' + crypto.randomUUID();
  const actor = await operatorActor(context.request, context.env), ts = Date.now();
  /* Les deux essais sont RÉSERVÉS avant l'insertion (limitReserve) : lire la
   * pause puis compter laissait une rafale parallèle passer toute entière
   * (CodeRabbit GPT 274). L'essai de création reste compté quoi qu'il arrive ;
   * celui de doublon est rendu dès que le code se révèle libre. */
  const dupeHold = await limitReserve(context.request, context.env, DUPE_SCOPE, actor.id);
  if (!dupeHold.ok) return dupeHold.response;
  const createHold = await limitReserve(context.request, context.env, CREATE_SCOPE, actor.id + '@' + merchant);
  if (!createHold.ok) { await limitRelease(context.env, dupeHold); return createHold.response; }
  /* L'unicité se décide DANS l'insertion : un SELECT puis un INSERT laissaient
   * deux ajouts simultanés du même code passer tous les deux. Le relevé ne
   * s'écrit que si la ligne existe bien (même batch, même transaction). */
  let stale = [];
  if (body.replaceOwner === true && Catalog.ownerTitle(role)) {
    try {
      const rows = await context.env.DB.prepare('SELECT id, role FROM staff_pins WHERE merchant = ?').bind(merchant).all();
      stale = (rows.results || []).filter((r) => Catalog.ownerTitle(r.role)).map((r) => String(r.id));
    } catch (_) { return json({ error: 'pin-storage-unavailable' }, 503); }
  }
  const staleMarks = stale.map(() => '?').join(',');
  let created = 0;
  try {
    const results = await context.env.DB.batch([
      context.env.DB.prepare(
        `INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts)
         SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM staff_pins WHERE merchant = ? AND pin IN (${candidates.map(() => '?').join(',')}))`
      ).bind(id, merchant, storedPin, name, role, ts, merchant, ...candidates),
      context.env.DB.prepare(`${AUDIT_INSERT} SELECT '', ?, 'staff-pin-create', '', ?, '', ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM staff_pins WHERE id = ?)`)
        .bind(merchant, name, actor.label, actor.id, JSON.stringify({ id, role }), ts, id),
      ...(stale.length ? [
        context.env.DB.prepare(`${AUDIT_INSERT}
          SELECT '', merchant, 'staff-pin-delete', name, '', 'owner-replaced', ?, ?, json_object('id', id, 'role', role), ?
            FROM staff_pins WHERE merchant = ? AND id IN (${staleMarks}) AND EXISTS (SELECT 1 FROM staff_pins WHERE id = ?)`)
          .bind(actor.label, actor.id, ts, merchant, ...stale, id),
        context.env.DB.prepare(`DELETE FROM staff_pins WHERE merchant = ? AND id IN (${staleMarks}) AND EXISTS (SELECT 1 FROM staff_pins WHERE id = ?)`)
          .bind(merchant, ...stale, id),
      ] : []),
    ]);
    created = Number(results && results[0] && results[0].meta && results[0].meta.changes) || 0;
  } catch (_) { await limitRelease(context.env, dupeHold); return json({ error: 'pin-storage-unavailable' }, 503); }
  if (!created) {
    // Le doublon garde sa réservation : c'est la faute comptée.
    try {
      await context.env.DB.prepare(`${AUDIT_INSERT} VALUES ('', ?, 'staff-pin-duplicate', '', '', '', ?, ?, ?, ?)`)
        .bind(merchant, actor.label, actor.id, JSON.stringify({ role }), ts).run();
    } catch (_) { /* le refus tient sans sa trace ; le compteur, lui, est passé */ }
    return json({ error: 'pin-exists' }, 409);
  }
  await limitRelease(context.env, dupeHold);   // code libre : pas de faute de doublon
  return json({ ok: true, pin: { id, name, role }, ...(stale.length ? { replaced: stale.length } : {}) });
}

export async function onRequestDelete(context) {
  const bad = await guard(context, true); if (bad) return bad;
  const url = new URL(context.request.url);
  let id = (url.searchParams.get('id') || '').trim();
  if (!id) { try { id = ((await context.request.json()).id || '').toString().trim(); } catch (_) {} }
  if (!id) return json({ error: 'id-required' }, 400);
  /* Le relevé est lu dans la ligne AVANT qu'elle disparaisse (même batch) : un id
     inconnu n'écrit rien, ni suppression ni trace. */
  const actor = await operatorActor(context.request, context.env), ts = Date.now();
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(`${AUDIT_INSERT}
        SELECT '', merchant, 'staff-pin-delete', name, '', '', ?, ?, json_object('id', id, 'role', role), ?
          FROM staff_pins WHERE id = ?`).bind(actor.label, actor.id, ts, id),
      context.env.DB.prepare(`DELETE FROM staff_pins WHERE id = ?`).bind(id),
    ]);
  } catch (_) { return json({ error: 'pin-storage-unavailable' }, 503); }
  return json({ ok: true });
}
