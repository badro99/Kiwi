// « Introductions » : les campagnes (une vidéo ou une image) que le God mode
// envoie aux commerces qu'il choisit. Une seule liste, lue par la route du patron
// (functions/api/whats-new.js) et par celle du God mode (functions/api/admin/introductions.js).
//
// Règles du patron de Kiwi (22 déc. 2026) :
//   · rien ne s'ouvre chez un commerce tant qu'on ne le lui a pas envoyé depuis
//     le God mode (Introductions › une campagne › cocher › Envoyer) ;
//   · un envoi se montre une fois, au patron seulement ; renvoyer la remontre une fois ;
//   · une petite croix en haut à droite, discrète, dès la première seconde ;
//   · les fichiers sont déposés par Claude, légers, il n'y a pas d'envoi de fichier dans l'interface.
//
// Ajouter une campagne : une entrée ici, et ses fichiers dans assets/media/nouveautes/ :
//   <id>-<v>-<fr|en|ar>-<computer|phone>.<mp4|webp>
//   vidéo : H.264 sans son, index en tête, 15 s au plus, moins de 5 Mo ;
//   image : WebP, moins de 400 Ko ; ordinateur 1728 × 1188, téléphone 900 × 1920.
// Un film ou une image refaite change de numéro (v) : les navigateurs ne gardent pas l'ancien.
// `needs` : le module du commerce sans lequel le bouton ne mène nulle part ; coupé chez lui, rien ne s'ouvre.
// `go` : le Kiwi.handlers du tableau de bord ouvert par le bouton de fin.

export const CAMPAIGNS = Object.freeze([
  Object.freeze({
    id: 'depenses-rapports', v: 1, kind: 'video', needs: 'expenses', go: 'nav-expenses',
    fr: { t: 'Où part l’argent de vos ventes', d: 'Dépenses, charges fixes et rapport, en 15 secondes.', go: 'Ouvrir Dépenses' },
    en: { t: 'Where your sales money goes', d: 'Expenses, fixed costs and the report, in 15 seconds.', go: 'Open Expenses' },
    ar: { t: 'فين كيمشيو فلوس المبيعات', d: 'المصاريف، المصاريف الثابتة والتقرير، فـ 15 ثانية.', go: 'حلّ المصاريف' },
  }),
]);

export const KINDS = Object.freeze({ video: 'mp4', image: 'webp' });
export const byId = (id) => CAMPAIGNS.find((c) => c.id === id) || null;
export const FEATURE = 'news-seen';

/* Ce que le navigateur reçoit d'une campagne : ni `needs`, ni rien d'autre. */
export const publicCampaign = (c) => ({ id: c.id, v: c.v, kind: c.kind, go: c.go || '', fr: c.fr, en: c.en, ar: c.ar });

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
export const parseDoc = (raw) => { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } };

/* Une ligne d'un document, propre : { sent, shows, shown, done }.
 *   sent  : l'heure du dernier envoi depuis le God mode (0 = jamais ou retiré)
 *   shown : l'heure de la dernière ouverture chez le patron */
export function entry(doc, id) {
  const v = doc && doc[id];
  if (!v || typeof v !== 'object') return { sent: 0, shows: 0, shown: 0, done: false };
  return { sent: num(v.sent), shows: num(v.shows), shown: num(v.shown), done: v.done === true };
}

/* pur : ce que le patron de ce commerce doit voir.
 *   own    : le document de ce commerce (l'envoi est fait à un commerce, pas à un compte)
 *   docs   : les documents de tous ses commerces (un patron de plusieurs commerces est une personne :
 *            vu dans l'un, un envoi fait avant ne s'ouvre plus dans l'autre)
 *   off    : la liste des modules coupés chez ce commerce */
export function forOwner(own, docs, off) {
  const out = [];
  for (const c of CAMPAIGNS) {
    const mine = entry(own, c.id);
    if (!mine.sent) continue;
    let shown = 0, done = false;
    for (const d of docs) { const e = entry(d, c.id); shown = Math.max(shown, e.shown); done = done || e.done; }
    const cut = !!(c.needs && off.includes(c.needs));
    out.push({ ...publicCampaign(c), due: !cut && mine.sent > shown, seen: shown > 0, done, off: cut });
  }
  return out;
}
