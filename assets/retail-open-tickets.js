/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · TICKETS OUVERTS (boutique et maison, peau 2027)
 * ---------------------------------------------------------------------------
 * Une cliente essaie encore, une autre attend à la caisse : la vendeuse met le
 * ticket de la première de côté, encaisse la seconde, puis reprend le premier.
 * Ni le stock ni le numéro ne bougent pour rien :
 *
 *  · le ticket courant est vidé SUR PLACE. Il garde son numéro, sa période et
 *    son identifiant de vente (`keep`), donc la vente suivante les reprend et
 *    aucun numéro n'est brûlé ; la reprise recopie les champs gardés de côté
 *    dans le ticket courant, vide, et garde à nouveau son numéro à lui ;
 *  · la réserve d'articles de la caisse est une projection en mémoire (« base
 *    moins le ticket ouvert », pos-boutique.js › stockAdd). Un ticket ouvert
 *    ne retient donc rien : on rend sa réserve à la mise de côté (`release`),
 *    on la reprend à la reprise (`hold`). Un ticket supprimé ne touche à rien ;
 *  · la liste est un document du magasin (store_docs « opentickets ») : chaque
 *    tablette de la boutique voit les mêmes tickets. Les suppressions et les
 *    reprises laissent une pierre tombale datée, sinon la fusion par
 *    identifiant ferait revenir un ticket déjà repris ailleurs. Avant une
 *    reprise on relit le serveur : un ticket déjà repris sur une autre caisse
 *    est refusé au lieu d'être encaissé deux fois ;
 *  · le TARIF du ticket (prix de gros) part avec lui et revient avec lui. Il
 *    restait sur la caisse : la cliente suivante payait le prix de gros.
 *    L'accord du responsable, lui, ne quitte pas cet appareil (OWN) : la liste
 *    partagée dit seulement quel tarif, une autre caisse redemande le code ;
 *  · un article parti du catalogue entre-temps quitte le ticket, et son nom se
 *    dit. La caisse butait dessus : « Ouvrir » ne faisait rien, et le panier
 *    entier était perdu (25 déc. 2026).
 *
 * LE TICKET EN COURS (draft) s'écrit sur CET appareil à chaque changement et
 * revient au démarrage : une page rechargée, un PC qui redémarre, et il fallait
 * tout rescanner. Trois règles :
 *  · jamais un ticket déjà encaissé : la vente est au journal sous le même
 *    identifiant (cfg.sold), la copie part ;
 *  · il revient avec son identité (`keep` : numéro, identifiant de vente). Un
 *    avoir déjà déduit ou une vente déjà partie se rejouent donc sans compter
 *    deux fois, et aucun numéro n'est brûlé ;
 *  · une copie par page. Au démarrage on ne reprend que celles dont la page
 *    n'existe plus : deux onglets de la même caisse gardent chacun leur panier.
 *
 * Démo (cfg.demo() vrai) : liste en mémoire seulement, rien ne part.
 * Les mutations du ticket passent par `keep`, jamais par un nom de champ connu
 * ici : ce fichier ne sait rien d'un ticket boutique ou maison.
 * ═══════════════════════════════════════════════════════════════════════════ */
const GONE_DAYS = 3;
const tr0 = (s) => (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s);
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (v) => JSON.parse(JSON.stringify(v));
const newId = () => 'otk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

/* Union par identifiant : la version la plus récente gagne, la pierre tombale
   gagne à égalité. Les tombes de plus de GONE_DAYS jours partent. */
function mergeLists(a, b) {
  const by = new Map();
  [...(a || []), ...(b || [])].forEach((e) => {
    if (!e || !e.id) return;
    const had = by.get(e.id);
    if (!had || (+e.upd || 0) > (+had.upd || 0) || ((+e.upd || 0) === (+had.upd || 0) && e.gone && !had.gone)) by.set(e.id, e);
  });
  const old = Date.now() - GONE_DAYS * 864e5;
  return [...by.values()].filter((e) => !(e.gone && (+e.upd || 0) < old)).sort((x, y) => (+y.at || 0) - (+x.at || 0));
}

const CSS = `
.kotk{display:flex;flex-direction:column;gap:12px}
.kotk-list{display:flex;flex-direction:column;gap:10px}
.kotk-card{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px 16px;padding:14px 16px;border-radius:var(--k-r-3,14px);background:var(--k-surface-2);border:1px solid var(--k-line);text-align:start}
.kotk-info{display:flex;flex-direction:column;gap:4px;min-width:0}
.kotk-top{display:flex;align-items:baseline;gap:10px;min-width:0}
.kotk-total{font-weight:600;font-size:var(--k-fs-heading);font-variant-numeric:tabular-nums;unicode-bidi:isolate;white-space:nowrap}
.kotk-when{color:var(--k-ink-2);white-space:nowrap;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.kotk-name,.kotk-items,.kotk-by{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kotk-items,.kotk-by{color:var(--k-ink-2)}
.kotk-acts{display:flex;gap:8px}
.kotk-empty{padding:28px 8px;text-align:center;color:var(--k-ink-2)}
@media (max-width:600px){.kotk-card{grid-template-columns:minmax(0,1fr)}.kotk-acts k-button{flex:1}}
`;
function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('kiwi-otk-css')) return;
  const st = document.createElement('style');
  st.id = 'kiwi-otk-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

/* cfg : scope, demo(), slug(), money(n), who(), current(), busy(), keep[],
   blank(), describe(ticket) → { name, total, count, items[] }, release(lines),
   hold(lines, same) (same : la page a été rechargée, l'appareil a gardé compté ce
   qu'il écrit lui-même), giveBack(lines) → rend cela quand la copie n'est ni payée
   ni reprise, after(still) (still : redessiner sans changer d'écran),
   toast(titre, durée ou détail, ton, détail), onChange(),
   known(line) → son article est encore au catalogue,
   price.read() / price.write(tarif, ask) / price.name(tarif) → le tarif du
   ticket, null au principal ; price.share(tarif) → le même sans l'accord,
   sold(gardé) → cette vente est déjà au journal (champs de `keep`), today(ms) →
   même journée de caisse */
const LATE = 15000;   /* le catalogue arrive parfois après la page : on l'attend avant de croire un article parti */
const sayGone = (names, toast, tr) => toast(tr('Article retiré du catalogue'), 9000, 'warn', tr('Retiré du ticket : {n}').replace('{n}', names.join(', ')));
function openTickets(cfg) {
  const tr = cfg.tr || tr0;
  const slug = () => { try { return String(cfg.slug() || ''); } catch (_) { return ''; } };
  const demo = () => { try { return !!cfg.demo(); } catch (_) { return true; } };
  const key = () => 'kiwi:openTickets:v1:' + slug();
  let LIST = [], OWN = {}, loadedFor = null, cloud = null, sheet = null, armed = null;   /* OWN : le tarif complet, avec son accord, des tickets rangés ICI */

  function load() {
    if (loadedFor === slug()) return;
    loadedFor = slug();
    LIST = []; OWN = {};
    if (demo() || !slug()) return;
    try { const d = JSON.parse(localStorage.getItem(key()) || 'null'); if (d && Array.isArray(d.list)) { LIST = mergeLists(d.list, []); OWN = d.own || {}; } } catch (_) {}
    ensureCloud();
  }
  function store() {
    Object.keys(OWN).forEach((id) => { if (!LIST.some((e) => e.id === id && !e.gone)) delete OWN[id]; });
    try { localStorage.setItem(key(), JSON.stringify({ list: LIST, own: OWN })); } catch (_) {}
  }
  function save() {
    if (demo() || !slug()) return;
    store();
    if (cloud) cloud.push(0);
  }
  function ensureCloud() {
    if (cloud || demo() || !window.KiwiCloudDoc) return cloud;
    cloud = window.KiwiCloudDoc.attach({
      feature: 'opentickets', slug,
      read: () => ({ list: LIST }),
      write: (doc) => {
        LIST = mergeLists(doc && doc.list, []);
        store();
        changed();
      },
      merge: (mine, theirs) => ({ list: mergeLists(mine && mine.list, theirs && theirs.list) }),
      isEmpty: (doc) => !doc || !Array.isArray(doc.list) || !doc.list.length,
    });
    cloud.bind();
    return cloud;
  }
  /* Relire le serveur sans faire attendre la caisse plus d'une seconde et demie. */
  function fresh() {
    if (!cloud) return Promise.resolve(false);
    return Promise.race([Promise.resolve(cloud.pull(false)).catch(() => false), new Promise((r) => setTimeout(() => r(false), 1500))]);
  }
  function changed() {
    if (sheet && sheet.isConnected) paint();
    try { if (cfg.onChange) cfg.onChange(); } catch (_) {}
  }
  const live = () => { load(); return LIST.filter((e) => !e.gone && e.scope === cfg.scope); };
  const tomb = (e) => { delete e.names; delete e.price; return Object.assign(e, { gone: 1, upd: Math.max(Date.now(), (+e.upd || 0) + 1), ticket: null, items: [] }); };
  const pieces = (n) => (n === 1 ? '1 ' + tr('article') : n + ' ' + tr('articles'));

  /* Le ticket prêt à être rangé, avec ce qui vit à côté de lui : son tarif, et
     le nom de chaque ligne (dit si l'article disparaît). */
  function entryOf(cur) {
    const d = cfg.describe(cur) || {}, keep = new Set(cfg.keep || []), ticket = {}, now = Date.now();
    Object.keys(cur).forEach((k) => { if (!keep.has(k)) ticket[k] = cur[k]; });
    return clone({ id: newId(), scope: cfg.scope, at: now, upd: now, by: cfg.who() || '', name: d.name || '', total: +d.total || 0, count: +d.count || 0,
      items: [...new Set((d.items || []).filter(Boolean))].slice(0, 4), names: d.items || [], price: (cfg.price && cfg.price.read()) || undefined, ticket });
  }
  function toList(e) {
    delete e.kept;
    if (e.ticket.reward) delete e.ticket.reward.reservation;   /* une réservation de récompense se refait à l'encaissement */
    if (e.price) { OWN[e.id] = e.price; e.price = cfg.price.share(e.price); }
    LIST = mergeLists([e], LIST);
    save();
  }
  /* Ses lignes encore vendables ; `lost` nomme les autres. */
  function readyOf(e) {
    const snap = clone(e.ticket), all = snap.lines || [], lost = [];
    (cfg.keep || []).forEach((k) => { delete snap[k]; });
    snap.lines = all.filter((ln, i) => !cfg.known || cfg.known(ln) || (lost.push((e.names || [])[i] || tr('Article')), false));
    return { snap, lost, price: (LIST.includes(e) ? OWN[e.id] || (e.price && cfg.price.share(e.price)) : e.price) || null,   /* un accord trouvé dans la liste partagée ne compte pas */
      none: all.length > 0 && !snap.lines.length };
  }
  const sayNone = (r) => cfg.toast(tr('Les articles de ce ticket ne sont plus au catalogue'), 6000, 'warn', r.lost.join(', '));
  function put(r, still) {
    const now = cfg.current();
    Object.assign(now, cfg.blank(), r.snap);
    if (cfg.price) cfg.price.write(r.price, !still);
    try { cfg.hold(now.lines, still); } catch (_) {}
    cfg.after(still);
    if (r.lost.length) sayGone(r.lost, cfg.toast, tr);
  }

  function park(opts) {
    load();
    const cur = cfg.current();
    if (!cur || !Array.isArray(cur.lines) || !cur.lines.length) return false;
    if (cfg.busy && cfg.busy()) { cfg.toast(tr('Terminez l’opération en cours avant de garder le ticket ouvert')); return false; }
    const e = entryOf(cur), lines = cur.lines, keep = new Set(cfg.keep || []);
    Object.keys(cur).forEach((k) => { if (!keep.has(k)) delete cur[k]; });
    Object.assign(cur, cfg.blank());
    toList(e);
    try { cfg.release(lines); } catch (_) {}
    if (cfg.price) cfg.price.write(null);   /* la cliente suivante paie le prix affiché */
    cfg.after();
    if (!(opts && opts.quiet)) cfg.toast(tr('Ticket gardé ouvert'), e.name);
    changed();
    return true;
  }

  function resume(id) {
    load();
    if (cfg.busy && cfg.busy()) { cfg.toast(tr('Terminez l’opération en cours avant de garder le ticket ouvert')); return Promise.resolve(false); }
    return fresh().then(() => {
      const e = LIST.find((x) => x.id === id);
      if (!e || e.gone || !e.ticket) { cfg.toast(tr('Ce ticket a déjà été rouvert sur une autre caisse')); paint(); return false; }
      const r = readyOf(e);
      if (r.none) { sayNone(r); return false; }
      const before = cfg.current();
      const parkedNow = before && before.lines && before.lines.length ? park({ quiet: true }) : false;
      const now = cfg.current();
      if (!now || (now.lines && now.lines.length)) return false;
      tomb(e);
      save();
      close();
      cfg.toast(tr('Ticket rouvert'), parkedNow ? tr('Le ticket en cours reste ouvert') : (e.name || ''));
      put(r);
      changed();
      return true;
    });
  }

  function remove(id) {
    const e = LIST.find((x) => x.id === id);
    if (!e || e.gone) return;
    tomb(e);
    save();
    cfg.toast(tr('Ticket ouvert supprimé'));
    changed();
  }

  /* ── le ticket en cours, gardé sur l'appareil ── */
  const readDraft = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; } };
  const dropDraft = (key) => { try { localStorage.removeItem(key); } catch (_) {} };
  let seat = null;   /* { slug, key : la copie de cette page, ours : son verrou est à nous, back : copies à reprendre, late, sig } */

  /* Appelée au début de chaque dessin du ticket : reprend, puis écrit ce qui a changé. */
  function draft() {
    if (demo() || !slug() || !cfg.current()) return;
    if (!seat || seat.slug !== slug()) { sit(); return; }
    if (seat.back.length) comeBack();
    if (seat.ours) keepDraft();
  }
  /* Le verrou d'une copie vit aussi longtemps que sa page. Une copie libre n'a
     donc plus de page : on la reprend. Celle de CET onglet avant le rechargement
     (sessionStorage) s'attend, l'ancienne page peut finir de se fermer ; celle
     d'un autre onglet ouvert reste chez lui. Sans verrou, une seule page. */
  function sit() {
    const root = 'kiwi:ticketDraft:v1:' + cfg.scope + ':' + slug() + ':', at = (k) => +(readDraft(k) || {}).at || 0;
    const s = seat = { slug: slug(), key: root + newId(), ours: false, back: [], late: 0, sig: null };
    let left = [], mine = '', locks = null;
    try { mine = sessionStorage.getItem(root) || ''; sessionStorage.setItem(root, s.key); } catch (_) {}
    try { left = Object.keys(localStorage).filter((k) => k.startsWith(root)).sort((a, b) => (b === mine) - (a === mine) || at(b) - at(a)); } catch (_) {}
    try { locks = navigator.locks; } catch (_) {}
    const take = (key) => new Promise((done) => { s.back.push({ key, done }); draft(); });
    const start = () => { s.ours = true; draft(); };
    if (!locks || !locks.request) { left.forEach(take); start(); return; }
    locks.request(s.key, () => { start(); return new Promise(() => {}); }).catch(() => {});
    left.forEach((key) => locks.request(key, key === mine ? {} : { ifAvailable: true }, (lock) => (lock ? take(key) : null)).catch(() => {}));
  }
  function comeBack() {
    const s = seat;
    load();
    while (s.back.length) {
      const { key, done } = s.back[0], e = readDraft(key), due = !!(e && e.ticket && !cfg.sold(e.kept || {}));
      const good = due && cfg.today(+e.at || 0);
      let r = null;
      if (good && !cfg.current().lines.length) {
        if (cfg.busy && cfg.busy()) return;   /* un échange est ouvert : au prochain dessin */
        r = readyOf(e);
        if (r.lost.length && s.late < 2) {
          if (!s.late) { s.late = 1; setTimeout(() => { s.late = 2; draft(); }, LATE); }
          return;
        }
      }
      s.back.shift();
      if (r && r.none) sayNone(r);
      else if (r) {
        Object.assign(r.snap, e.kept);
        put(r, true);
        const d = cfg.describe(cfg.current()) || {};
        if (d.count) cfg.toast(tr('Ticket en cours retrouvé'), pieces(d.count) + ' · ' + cfg.money(d.total));
      } else if (due && e.ticket.lines.length) {
        try { if (cfg.giveBack) cfg.giveBack(e.ticket.lines); } catch (_) {}
        if (good) {   /* une vente a déjà commencé : l'autre attend dans la liste */
          toList(e);
          cfg.toast(tr('Ticket gardé ouvert'), pieces(e.count) + ' · ' + cfg.money(e.total));
          changed();
        }
      }
      dropDraft(key);
      done();
    }
  }
  function keepDraft() {
    const cur = cfg.current(), e = entryOf(cur);
    e.kept = {};
    (cfg.keep || []).forEach((k) => { if (cur[k] && cur[k] !== true) e.kept[k] = cur[k]; });
    const sig = JSON.stringify([e.ticket, e.price, e.kept]);
    if (sig === seat.sig) return;
    seat.sig = sig;
    if (!e.ticket.lines.length && !e.name && !e.price) { dropDraft(seat.key); return; }
    try { localStorage.setItem(seat.key, JSON.stringify(e)); } catch (_) { dropDraft(seat.key); }   /* stockage plein : pas de copie plutôt qu'une copie incomplète */
  }

  function when(at) {
    const d = new Date(+at || 0), now = new Date();
    const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? hm : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + hm;
  }
  function cardHtml(e) {
    const list = e.price && cfg.price ? cfg.price.name(e.price) : '';
    const items = pieces(e.count) + (e.items && e.items.length ? ' · ' + e.items.join(', ') : '');
    const del = armed === e.id;
    return '<article class="kotk-card" data-otk-id="' + escHtml(e.id) + '"><div class="kotk-info">'
      + '<div class="kotk-top"><span class="kotk-total">' + escHtml(cfg.money(e.total)) + '</span><span class="kotk-when k-foot">' + escHtml(when(e.at) + (list ? ' · ' + list : '')) + '</span></div>'
      + '<div class="kotk-name k-body-s">' + escHtml(e.name || tr('Sans cliente')) + '</div>'
      + '<div class="kotk-items k-foot">' + escHtml(items) + '</div>'
      + (e.by ? '<div class="kotk-by k-foot">' + escHtml(tr('Ouvert par {n}').replace('{n}', e.by)) + '</div>' : '')
      + '</div><div class="kotk-acts"><k-button variant="primary" data-otk="open" label="' + escHtml(tr('Ouvrir')) + '"></k-button>'
      + '<k-button variant="tonal-danger" data-otk="del" label="' + escHtml(del ? tr('Confirmer') : tr('Supprimer')) + '"></k-button></div>'
      + '</article>';
  }
  function paint() {
    if (!sheet) return;
    const list = live();
    sheet.setAttribute('heading', tr('Tickets ouverts') + (list.length ? ' · ' + list.length : ''));
    const body = sheet.querySelector('.kotk');
    if (body) body.innerHTML = list.length ? '<div class="kotk-list">' + list.map(cardHtml).join('') + '</div>' : '<p class="kotk-empty k-body">' + escHtml(tr('Aucun ticket ouvert')) + '</p>';
  }
  function close() {
    if (!sheet) return;
    const s = sheet;
    sheet = null; armed = null;
    s.removeAttribute('open');
    setTimeout(() => s.remove(), 400);
  }
  function openSheet() {
    load();
    if (!customElements.get('k-sheet')) return false;
    injectCss();
    if (sheet) close();
    const s = document.createElement('k-sheet');
    s.className = 'kotk-sheet';
    s.innerHTML = '<div class="kotk"></div>';
    document.body.appendChild(s);
    sheet = s;
    paint();
    s.addEventListener('kiwi:action', (ev) => {
      const d = ev.detail || {};
      if (d.action === 'k.sheet.close') { close(); return; }
      if (d.action !== 'k.button.press') return;
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-otk]') : null;
      const card = btn && btn.closest('[data-otk-id]');
      if (!card) return;
      const id = card.getAttribute('data-otk-id');
      if (btn.getAttribute('data-otk') === 'open') { resume(id); return; }
      if (armed === id) { armed = null; remove(id); return; }
      armed = id; paint();
      setTimeout(() => { if (armed === id) { armed = null; paint(); } }, 4000);
    });
    s.setAttribute('open', '');
    fresh().then(() => { if (sheet === s) paint(); });
    return true;
  }

  /* Le bouton du pied : « Garder ouvert » sur un ticket plein, la liste sur
     un ticket vide (comme les caisses de mode : un seul bouton, son état dit
     ce qu'il fait). */
  function button(cur) {
    const full = !!(cur && cur.lines && cur.lines.length);
    const n = live().length;
    if (full) return { label: tr('Garder ouvert'), disabled: false, run: () => park() };
    return { label: n ? tr('Tickets ouverts') + ' · ' + n : tr('Aucun ticket ouvert'), disabled: !n, run: openSheet };
  }

  return { park, resume, remove, list: live, open: openSheet, close, button, draft };
}

export { openTickets, mergeLists, sayGone };
