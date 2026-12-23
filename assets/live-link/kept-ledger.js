/* kept-ledger.js · le registre des ventes déjà sur cet appareil fait-il foi ?
 *
 * Le tableau de bord garde les ventes reçues (KiwiSales, KiwiRefunds). Il
 * relisait pourtant toute l'histoire du commerce à chaque ouverture : 23
 * requêtes et 13 secondes pour 10 000 ventes, sur un téléphone moyen, pour
 * retomber sur les mêmes lignes.
 *
 * Il part maintenant d'un REPÈRE posé à la fin d'une lecture complète :
 *   · cursor · jusqu'à quelle vente le registre était complet ;
 *   · fence  · où en était, à ce moment, le journal des modifications.
 * À l'ouverture suivante, UNE requête donne les ventes d'après, et une preuve
 * pour celles d'avant (functions/api/feed.js › keptProof) : leur nombre, leur
 * total, et les lignes modifiées depuis. Même nombre et même total ici : le
 * registre fait foi. Le moindre écart, un repère trop ancien, un autre commerce,
 * une autre forme de ligne : l'appareil relit tout, comme avant.
 *
 * Rien ici ne modifie une vente. */

/* À augmenter quand le pont (bridgeToStore) range un champ de plus : les
   registres existants se relisent alors une fois, en entier. */
const SHAPE = 1;
/* Une relecture complète par semaine, quoi qu'il arrive : le nom d'un serveur
   ou le canal d'un bon viennent d'autres tables que le journal ne suit pas. */
const WEEK = 7 * 86400000;
const KEY = 'kiwiFeedMark:';
const READY_MS = 1500;
/* Aujourd'hui, hier, et le même jour la semaine d'avant : ce que l'accueil compare. */
const RECENT = 8.5 * 86400000;

let proven = null;        // le repère que le serveur a confirmé pendant cette ouverture
let replay = null;        // le commerce à relire, la preuve ne valant plus
let tip = null;           // où s'est terminée la lecture complète de cette ouverture
let link = null;          // ce que live-link.js prête : merchant(), read(adresse), place(lignes, commerce)
let first = null;         // les derniers jours, demandés avant toute l'histoire : { tenant, done }

const whole = (n) => Number.isSafeInteger(n) && n > 0;
const cents = (row) => Math.abs(row.amountCents != null
  ? Math.round(Number(row.amountCents)) : Math.round(Number(row.amount || 0) * 100));

function scope(venue) {
  try { return String(window.KiwiSales.scope(venue) || ''); } catch (_) { return ''; }
}
/* Les lignes venues du serveur, jusqu'au curseur. Une vente saisie à la main
   n'en a pas : le serveur ne la connaît pas, elle ne compte pas ici. */
function rows(venue, cursor) {
  const upTo = (list) => (list || []).filter((row) => { const c = Number(row && row.cursor) || 0; return c > 0 && c <= cursor; });
  const refunds = window.KiwiRefunds;
  return { sales: upTo(window.KiwiSales.list(venue)), refunds: upTo(refunds && refunds.list && refunds.list(venue)) };
}
function tally(venue, cursor) {
  const { sales, refunds } = rows(venue, cursor), all = sales.concat(refunds);
  return { n: all.length, cents: all.reduce((sum, row) => sum + cents(row), 0) };
}

export const keptLedger = {
  /* Le repère de ce registre, ou null. Attend que le registre soit chargé (un
     gros registre vit dans IndexedDB), jamais plus de READY_MS. */
  async open(tenant, venue) {
    try {
      const ready = window.KiwiSales && window.KiwiSales.ready;
      if (ready) await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, READY_MS))]);
      const at = scope(venue);
      if (!tenant || !at) return null;
      const mark = JSON.parse(localStorage.getItem(KEY + at) || 'null');
      const age = Date.now() - Number(mark && mark.at);
      if (!mark || mark.v !== SHAPE || mark.tenant !== tenant || !(age >= 0 && age < WEEK) ||
          !whole(mark.cursor) || !whole(mark.fence) || !tally(venue, mark.cursor).n) return null;
      return { scope: at, venue, tenant, cursor: mark.cursor, fence: mark.fence, at: mark.at, n: 0 };
    } catch (_) { return null; }
  },
  /* La semaine part dès que le serveur a accepté le code de ce commerce, pendant le bonjour. */
  connect(lent) {
    link = lent;
    if (window.addEventListener) window.addEventListener('kiwi:shop-open', () => { this.recent(link.merchant()); });
  },
  /* Pas de repère : toute l'histoire va être relue, la plus vieille vente d'abord, et la
     journée d'aujourd'hui arriverait la dernière (4 s pour 10 000 ventes en 4G : la courbe
     disait 0 MAD sous un chiffre juste). Les derniers jours passent devant, en une demande
     faite une fois ; la relecture repasse dessus ensuite. Rend le point du journal des
     modifications lu AVANT ces lignes (tout ce qui a changé depuis se relit), ou null.
     Un appareil qui ne garde qu'une partie de l'histoire (sales-history.js) n'en a pas besoin. */
  recent(tenant) {
    if (!link || !tenant || !window.KiwiSales || (window.KiwiSalesReconcile && window.KiwiSalesReconcile.coverage() != null)) return Promise.resolve(null);
    if (!first || first.tenant !== tenant) first = { tenant, done: this.open(tenant, window.KiwiVenue && window.KiwiVenue.getVenue()).then(async (mark) => {
      if (mark) return null;
      const page = await link.read('/api/feed?merchant=' + encodeURIComponent(tenant) + '&from=' + Math.floor(Date.now() - RECENT) + '&cf=1');
      if (!page || page.error || page.merchant !== tenant || !Array.isArray(page.sales) || !Number.isSafeInteger(page.changeFence)) return null;
      link.place(page.sales.slice().reverse(), tenant);
      return page.changeFence;
    }).catch(() => null) };
    return first.done;
  },
  /* La preuve du serveur contre ce registre : `place` range d'abord les lignes
     modifiées, puis nombre et total doivent tomber juste. `mark.n` > 0 : prouvé. */
  accept(mark, proof, place) {
    proven = null;
    try {
      if (proof && Array.isArray(proof.again)) {
        proven = mark;
        place(proof.again);
        const here = tally(mark.venue, mark.cursor);
        if (proven && here.n === proof.n && here.cents === proof.cents) { mark.n = proof.n; return true; }
      }
    } catch (_) { /* rien n'est prouvé */ }
    proven = null;
    try { localStorage.removeItem(KEY + mark.scope); } catch (_) { /* il sera refusé de nouveau */ }
    return false;
  },
  /* Cette vente est-elle dans le registre prouvé ? */
  covers(tenant, cursor) { return !!proven && proven.tenant === tenant && cursor <= proven.cursor; },
  /* Combien de lignes du serveur : les prouvées, plus celles reçues depuis (`fed`, la liste du pont). */
  count(tenant, fed) {
    if (!proven || proven.tenant !== tenant) return fed.length;
    return proven.n + fed.filter((row) => row.tenant !== tenant || Number(row.s.cursor) > proven.cursor).length;
  },
  /* Les curseurs que la preuve couvre : le ménage du registre ne les retire pas. */
  cursors(tenant) {
    const { sales, refunds } = proven && proven.tenant === tenant ? rows(proven.venue, proven.cursor) : { sales: [], refunds: [] };
    return { sales: sales.map((row) => Number(row.cursor)), refunds: refunds.map((row) => Number(row.cursor)) };
  },
  /* L'établissement affiché a changé de registre : la preuve portait sur l'autre. */
  displaced(tenant, venue) {
    if (!proven || proven.tenant !== tenant || scope(venue) === proven.scope) return false;
    proven = null; replay = tenant;
    return true;
  },
  replays(tenant) { const due = replay === tenant; if (due) replay = null; return due; },
  drop() { proven = null; },
  /* La lecture est complète jusqu'à `cursor` : poser le repère de ce registre. */
  complete(tenant, venue, cursor, fence, at) {
    tip = tenant && whole(cursor) && whole(fence) ? { tenant, cursor, fence, at: at || Date.now(), kept: '' } : null;
    this.follow(tenant, venue);
  },
  /* Le pont vient de ranger les ventes dans ce registre-ci. À la toute première
     visite l'établissement change d'identifiant en route : le repère suit. */
  follow(tenant, venue) {
    try {
      const key = scope(venue);
      if (!tip || tip.tenant !== tenant || !key || tip.kept === key || !tally(venue, tip.cursor).n) return;
      const { kept, ...mark } = tip;
      localStorage.setItem(KEY + key, JSON.stringify({ v: SHAPE, ...mark }));
      tip.kept = key;
    } catch (_) { /* stockage plein : la prochaine ouverture relit tout */ }
  },
};
