// GET /api/till-payees?merchant=<slug>
//   Qui peut recevoir l'argent d'une sortie de caisse : l'équipe (id, nom,
//   rôle ; ce que chacun a déjà reçu ce mois-ci pour le patron seulement) et les
//   fournisseurs actifs (id, nom). Lu par la feuille « Sortie de caisse »
//   (assets/till-categories.js) quand on touche « Personnel et avances » ou
//   « Fournisseurs ». Voir ./_till-payee.js pour ce que devient le choix.
//
// GET /api/till-payees?merchant=<slug>&newcomers=1   (patron seulement)
//   Les noms tapés à la caisse qui ne sont ni dans l'équipe ni dans les
//   fournisseurs : le tableau de bord demande « Ajouter Karim ? »
//   (assets/till-newcomers.js).
// GET /api/till-payees?merchant=<slug>&advances=2026-12   (patron seulement)
//   Ce que chacun a reçu à la caisse ce mois commercial-là, par fiche de
//   l'équipe : { members: { <id>: { cents, count, lines } }, others: [...] }.
//   Les noms tapés rejoignent leur fiche (foldToTeam) ; ceux qui ne trouvent
//   personne restent dans « others » sous le nom tapé. Lu par la page Équipe
//   (assets/team/advances.js).
// POST /api/till-payees { merchant, action:'paid', id, method, category, amountCents, … }   (caisse)
//   Une dépense réglée hors du tiroir, ou à payer plus tard (./_till-paid.js).
// POST /api/till-payees { merchant, action:'adopt-supplier', name }   (patron)
//   Crée la fiche fournisseur et met ses paiements de caisse sur son relevé.
//
// La caisse appairée du magasin, ou la session du patron. Jamais un code, un
// mot de passe, un téléphone, un RIB : la liste ne porte que de quoi nommer.
import { json, isTillFor } from '../auth/_lib.js';
import { ownerMerchant } from './_private.js';
import { listSuppliers } from './_suppliers.js';
import Former from '../../assets/team/former.js';
import { monthAdvanceTotals, monthAdvances, newcomers, adoptSupplier, nameKey } from './_till-payee.js';
import { ledgerActor, readBody } from './suppliers/_access.js';
import { provenActor } from './_permissions.js';
import { byOwner, readPaid, recordPaid } from './_till-paid.js';

const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MEMBER_ID = /^[A-Za-z0-9._-]{1,80}$/;
const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

export function staffFromTeam(doc) {
  const members = doc && Array.isArray(doc.members) ? doc.members : [];
  const seen = new Set();
  const out = [];
  for (const m of members) {
    if (!m || typeof m !== 'object' || m.deleted) continue;
    const id = String(m.id || '');
    if (!MEMBER_ID.test(id) || seen.has(id)) continue;
    const name = text(m.name || [m.firstName, m.lastName].filter(Boolean).join(' '), 80);
    if (!name) continue;
    seen.add(id);
    out.push({ id, name, role: text(m.function || m.role, 40) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const merchant = String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64);
  if (!SLUG.test(merchant)) return json({ error: 'bad-merchant' }, 400);
  let allowed = false;
  try { allowed = await isTillFor(request, env, merchant); } catch (_) { allowed = false; }
  if (!allowed) {
    try { allowed = (await ownerMerchant(request, env, merchant)) === merchant; } catch (_) { allowed = false; }
  }
  if (!allowed) return json({ error: 'forbidden' }, 403);
  const wantsNew = new URL(request.url).searchParams.get('newcomers') === '1';
  const advMonth = new URL(request.url).searchParams.get('advances');
  /* What each person already took this month is pay information: the owner
     sees it, a till shared by the team does not. */
  let owner = null;
  try { owner = await ledgerActor(request, env, merchant); } catch (_) { owner = null; }
  if ((wantsNew || advMonth != null) && !owner) return json({ error: 'owner-required' }, 403);

  let team = null;
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant).first();
    team = row && row.data ? JSON.parse(row.data) : null;
  } catch (_) { team = null; }
  const members = team && Array.isArray(team.members) ? team.members : [];
  if (advMonth != null) {
    const got = await monthAdvances(env, merchant, advMonth, members, team && team.former);
    if (!got) return json({ error: 'bad-month' }, 400);
    /** @type {{ members: Record<string, { name: string, cents: number, count: number, lines: unknown }>, others: { name: string, cents: number, count: number, lines: unknown }[] }} */
    const out = { members: {}, others: [] };
    const named = new Map(staffFromTeam({ members: Former.everyone(team) }).map((x) => [x.id, x.name]));
    for (const [id, v] of Object.entries(got)) {
      if (id.startsWith('name:')) out.others.push({ name: text(v.name || id.slice(5), 80), cents: v.cents, count: v.count, lines: v.lines });
      else out.members[id] = { name: named.get(id) || '', cents: v.cents, count: v.count, lines: v.lines };
    }
    out.others.sort((a, b) => b.cents - a.cents);
    return json({ ok: true, merchant, month: advMonth, ...out });
  }
  let month = null;
  if (owner) { try { month = await monthAdvanceTotals(env, merchant, Date.now(), members); } catch (_) { month = null; } }
  const staff = staffFromTeam(team).map((s) => (month ? { ...s, monthCents: month[s.id] || 0 } : s));
  let suppliers = [];
  try {
    suppliers = (await listSuppliers(env, merchant))
      .filter((s) => Number(s.archived) !== 1)
      .map((s) => ({ id: String(s.id), name: text(s.name, 80), ...(Number(s.terms_days) > 0 ? { termsDays: Number(s.terms_days) } : {}) }))
      .filter((s) => s.name);
  } catch (_) { suppliers = []; }
  if (wantsNew) {
    const known = new Set([...staff.map((x) => 'staff:' + nameKey(x.name)), ...suppliers.map((x) => 'supplier:' + nameKey(x.name))]);
    const list = (await newcomers(env, merchant)).filter((x) => !known.has(x.kind + ':' + x.key));
    return json({ ok: true, merchant, newcomers: list });
  }
  return json({ ok: true, merchant, staff, suppliers });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const read = await readBody(request, 4096);
  if (read.error) return json({ error: read.error }, 400);
  const merchant = String(read.body.merchant || '').slice(0, 64);
  if (!SLUG.test(merchant)) return json({ error: 'bad-merchant' }, 400);
  /* La caisse du magasin note ce qu'elle a réglé hors du tiroir, ou paiera plus
     tard. L'auteur vient des preuves signées, jamais de la requête. */
  if (read.body.action === 'paid') {
    let till = false;
    try { till = await isTillFor(request, env, merchant); } catch (_) { till = false; }
    const boss = till ? null : await ledgerActor(request, env, merchant, { write: true });
    if (!till && !boss) return json({ error: 'forbidden' }, 403);
    const paid = readPaid(read.body);
    if (!paid.value) return json({ error: paid.error }, 400);
    let who = boss ? { name: boss.name, owner: true } : null;
    if (till) {
      const proven = await provenActor(env, merchant, { actProof: read.body.actProof, sellerProof: read.body.sellerProof },
        { kind: 'cash', move: 'out', amountCents: paid.value.amountCents, at: paid.value.at, ref: paid.value.id });
      who = { name: (proven && proven.name) || '', owner: await byOwner(env, merchant, proven) };
    }
    const res = await recordPaid(env, merchant, paid.value, who);
    return json(res, res.ok ? 200 : res.error === 'unknown-supplier' || res.error === 'idempotency-conflict' ? 409 : 503);
  }
  const actor = await ledgerActor(request, env, merchant, { write: true });
  if (!actor) return json({ error: 'owner-required' }, 403);
  if (read.body.action !== 'adopt-supplier') return json({ error: 'bad-action' }, 400);
  const name = text(read.body.name, 80);
  if (!name) return json({ error: 'name-required' }, 400);
  const done = await adoptSupplier(env, merchant, name, { by: actor.name });
  return json(done, done.ok ? 200 : 503);
}
