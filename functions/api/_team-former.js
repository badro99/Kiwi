// Enregistrer l'équipe : qui part, ce qui reste d'eux, quand leur accès finit.
//
// Le tableau de bord d'aujourd'hui envoie `former` et les étapes d'un salaire
// (assets/team/former.js, assets/team/pay-rule.js). L'app iPhone embarque sa
// propre copie du tableau de bord : pendant des mois encore, une ancienne copie
// supprimera quelqu'un ou changera un salaire sans rien savoir de tout cela. Le
// serveur tient donc la promesse à sa place :
//   · quelqu'un de retiré sans un mot garde sa paie et ses heures dans les mois
//     travaillés, son dernier jour est celui du retrait ;
//   · un salaire ou un taux de commission changé sans dire depuis quand l'est
//     depuis ce mois-ci ;
//   · un dernier jour passé sort la personne de l'équipe, au premier
//     enregistrement venu ; d'ici là `accessEnds` ferme les portes.
import Former from '../../assets/team/former.js';
import PayRule from '../../assets/team/pay-rule.js';
import Catalog from '../../assets/permissions-catalog.js';
import { addBusinessDays, businessBoundary, businessDate, merchantCutoff, merchantZone } from './_business-day.js';
import { edits, fieldOf, keepMemberFields, sign, signField } from './_team-fields.js';

const rows = (list) => (Array.isArray(list) ? list : []).filter((m) => m && typeof m === 'object');
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* Pierres tombales du document `team` : [{ id, ts }]. Le navigateur fusionne par
 * UNION de membres, donc un appareil resté sur l'ancien roster (ou une version
 * d'assets/team.js qui ignore `removed`) renvoyait le salarié supprimé, et le
 * serveur le réinscrivait dans `employee-access` : la personne retirée gardait
 * sa connexion à l'app employé. Le serveur garde donc l'union des deux listes et
 * retire ces ids du roster entrant, quel que soit le client qui écrit. `erased`
 * (« Ajouté par erreur ») ne se perd jamais. */
export function keepTeamTombstones(previous, incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return incoming;
  const byId = new Map();
  const add = (list) => rows(list).forEach((r) => {
    const id = typeof r.id === 'string' ? r.id.slice(0, 96) : '';
    if (!id) return;
    const seen = byId.get(id), erased = r.erased === true || !!(seen && seen.erased);
    byId.set(id, { id, ts: Math.max(Number(r.ts) || 0, seen ? seen.ts : 0), ...(erased ? { erased } : {}) });
  });
  add(previous && previous.removed);
  add(incoming.removed);
  if (!byId.size) return incoming;
  const removed = [...byId.values()].sort((a, b) => b.ts - a.ts).slice(0, 200);
  const gone = new Set(removed.map((r) => r.id));
  const members = (Array.isArray(incoming.members) ? incoming.members : [])
    .filter((m) => !(m && gone.has(String(m.id || ''))));
  return { ...incoming, members, removed };
}

/* Ce qu'un navigateur reçoit. Un champ du document qu'il ne connaît pas, il le renvoie SANS : sa fusion diffère alors
 * de la copie du serveur, il l'écrit, l'autre tableau de bord ouvert fait pareil, et les deux se réécrivent l'équipe
 * sans fin (tools/team-former-sync-test.mjs). Donc jamais ce que le serveur tient seul (`hoursCredited`, `accessEnds`),
 * et `former`, avec les heures de ces personnes et la marque `erased`, à qui le demande. */
export function teamView(doc, knowsFormer) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return doc;
  const { hoursCredited, accessEnds, ...rest } = doc;
  /* Le passé du taux de qui est parti sert au calcul d'ici, à aucun écran ; un tableau de bord qui l'ignore le perdrait. */
  const former = doc.former && rows(doc.former).map(({ rateHistory, ...m }) => m);
  delete rest.former;
  if (knowsFormer) return former ? { ...rest, former } : rest;
  const left = new Set(rows(former).map((m) => String(m.id)));
  if (left.size) rest.hours = Object.fromEntries(Object.entries(plain(rest.hours)).filter(([id]) => !left.has(id)));
  if (rest.removed) rest.removed = rows(rest.removed).map(({ erased, ...r }) => r);
  return rest;
}

/* Les heures rendues à quelqu'un qu'une ancienne app vient de supprimer : elle les disait effacées, et le registre de
 * fusion (assets/field-merge.js) le répéterait à chaque tableau de bord. */
function givenBack(doc, id, days, now) {
  const keys = new Set(days.map((day) => JSON.stringify(['hours', id, day])));
  for (const row of edits(doc)) if (keys.has(fieldOf(row))) sign(row, now);
}

/* Le document à écrire, à partir de celui d'avant et de celui qu'on reçoit. */
export async function keepTeam(env, merchant, previous, incoming, now = Date.now()) {
  /* Une ancienne app ne connaît pas le passé d'une paie (ni `former`). Les étapes qu'elle porte parfois viennent d'une
     copie d'ici, reprises par sa fusion ; son enregistrement suivant les renvoie telles quelles, sans celle que nous venons
     d'ajouter. Le passé reste donc le nôtre, et la nouvelle paie qu'elle donne vaut à partir de ce mois. */
  const oldApp = !(incoming && Array.isArray(incoming.former));
  const silent = new Set(rows(incoming && incoming.members).filter((m) => oldApp || !Object.hasOwn(m, 'payHistory')).map((m) => String(m.id)));
  let doc = keepTeamTombstones(previous, incoming);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return doc;
  keepMemberFields(previous, doc);
  const before = new Map(rows(previous && previous.members).filter((m) => m.id && !m.deleted).map((m) => [String(m.id), m]));
  const past = (m, steps, field = 'payHistory') => {
    if (JSON.stringify(steps || []) === JSON.stringify(m[field] || [])) return;
    m[field] = steps || []; signField(doc, previous, ['members', { id: m.id }, field], now);
  };
  const raised = rows(doc.members).filter((m) => {
    const was = silent.has(String(m.id)) && before.get(String(m.id));
    if (was && PayRule.samePay(was, m)) past(m, was.payHistory);
    return was && !PayRule.samePay(was, m);
  });
  /* Le taux de commission : son passé dit à quel taux il mène (pay-rule.js › rate.knows), donc une app qui ne le connaît
     pas se voit, quel que soit son âge. */
  const rerated = rows(doc.members).filter((m) => {
    const was = before.get(String(m.id));
    if (!was || (!oldApp && PayRule.rate.knows(m))) return false;
    if (!PayRule.rate.same(was, m)) return true;
    past(m, was.rateHistory, 'rateHistory');
    return false;
  });
  const known = new Set(Former.merge(previous && previous.former, doc.former, doc.removed).map((m) => m.id));
  const erased = Former.erasedIds(doc.removed), here = rows(doc.members);
  const dropped = rows(doc.removed).filter((r) => before.has(r.id) && !known.has(r.id) && !erased.has(r.id));
  const leaving = rows(doc.members).some((m) => m.lastDay);

  if (raised.length || rerated.length || dropped.length || leaving) {
    const [zone, cutoff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant)]);
    const dayOf = (ts) => businessDate(ts, cutoff, zone), endOf = (day) => businessBoundary(addBusinessDays(day, 1), cutoff, zone);
    for (const m of raised) past(m, /** @type {any} */ (PayRule.setPay(before.get(String(m.id)), m, dayOf(now).slice(0, 7))).payHistory);
    for (const m of rerated) past(m, PayRule.rate.set(before.get(String(m.id)), m, dayOf(now).slice(0, 7)).rateHistory, 'rateHistory');
    const former = dropped.map((r) => {
      const m = before.get(r.id), ts = Math.min(r.ts || now, now), day = dayOf(ts);
      return Former.record(m, m.lastDay && m.lastDay < day ? m.lastDay : day, ts);
    });
    const over = Former.sweep(doc.members, dayOf(now), endOf);
    doc = { ...doc, former: [...rows(doc.former), ...former, ...(over ? over.former : [])] };
    if (over) doc = keepTeamTombstones({ removed: over.removed }, { ...doc, members: over.members });
    /* Le titre de propriétaire n'est jamais fermé par une date. */
    const ends = rows(doc.members).filter((m) => Former.isDay(m.lastDay) && !Catalog.ownerTitle(m.function)).map((m) => [String(m.id), endOf(m.lastDay)]);
    if (ends.length) doc.accessEnds = Object.fromEntries(ends); else delete doc.accessEnds;
  } else delete doc.accessEnds;

  if (doc.former || (previous && previous.former)) {
    const rated = new Map([...before.values(), ...here, ...rows(previous && previous.former)].filter((m) => m.rateHistory).map((m) => [String(m.id), m.rateHistory]));
    doc.former = Former.merge(previous && previous.former, doc.former, doc.removed)
      .map((m) => (rated.has(m.id) ? { ...m, rateHistory: rated.get(m.id) } : m));
  }
  if ((doc.former && doc.former.length) || erased.size) {
    const hours = { ...plain(doc.hours) }, had = plain(previous && previous.hours);
    rows(doc.former).forEach(({ id }) => {
      const days = Object.keys(plain(had[id]));
      if (!days.length || Object.keys(plain(hours[id])).length) return;
      hours[id] = had[id]; givenBack(doc, id, days, now);
    });
    erased.forEach((id) => { delete hours[id]; });
    doc.hours = hours;
  }
  return doc;
}
