/* Supermarché · ce que la caisse boutique fait en plus pour une épicerie.
 *
 * Un supermarché vend comme une boutique (codes-barres, stock, clients, carte
 * de fidélité, retours), mais vite, sans tailles ni couleurs, et une partie au
 * poids. Ce fichier ne s'allume que pour un magasin dont le métier est
 * « epicerie » (isMarket) ; une boutique ordinaire ne passe jamais ici.
 *
 *   · un article touché part au ticket, sans fiche ;
 *   · un article au kilo ouvre la pesée (en poids, ou « pour 20 dirhams ») ;
 *   · l'étiquette d'une balance se lit comme un code-barres ;
 *   · un code inconnu se crée sur place, en trois champs, et se vend ;
 *   · une photo quand l'article n'en a pas : notre icône par son code-barres
 *     (assets/market-icons.js), sinon une photo de rayon (assets/stock-pics.js).
 *
 * Les règles d'argent et de stock vivent dans by-weight.js. */
import { lookupProduct } from '../market-stock.js?v=33';
import { ourIcon } from '../market-shelf.js?v=10';
import { basePid, gramsFor, isWeighed, parseWeighed, plainSize, scaleKeys, scaleLabel, sellsByWeight, weighedPid, weighedProduct, weighedPromo, weighedTotal, weightLabel } from './by-weight.js?v=8';

export const tr = (s) => (globalThis.window?.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s);
let seen = { at: 0, on: false };
/* Le magasin appairé est-il un supermarché ? Relu au plus une fois par seconde :
   la grille pose la question à chaque carte. */
export function isMarket() {
  const now = Date.now();
  if (now - seen.at < 1000) return seen.on;
  let v = null;
  try { v = window.KiwiPlatform?.pairedVenue?.() || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) {}
  seen = { at: now, on: String((v && (v.subtype || v.type)) || '').toLowerCase() === 'epicerie' };
  return seen.on;
}
/* La liste des icônes part dès le chargement : prête avant la première grille, elle évite de la dessiner deux fois.
   La réponse n'est pas gardée : le magasin peut s'appairer dans la seconde. */
if (isMarket()) ourIcon(null);
seen.at = 0;
/* Ce qu'on écrit d'une taille : rien pour « TU » au supermarché. */
export const saySize = (size) => (isMarket() ? plainSize(size) : size);
/* « TU » ou « TU · Sans couleur » dans un mouvement : rien à dire non plus. */
export const sayVariant = (v) => (isMarket() && /^TU\b/.test(String(v || '')) ? '' : v);
/* « Cliente de passage » est un mot de boutique. */
export const walkIn = () => (isMarket() ? 'Client de passage' : 'Cliente de passage');
/* La caisse boutique parle d'une cliente. Un supermarché sert tout le monde : ses
   écrans disent « client », partout, sans réécrire chaque phrase de la boutique.
   Le français seulement ; l'anglais et l'arabe partent de la phrase d'origine,
   qu'on remet en place avant qu'ils la traduisent. */
/* Le menu « Livraisons » n'a rien à montrer quand le magasin ne livre pas contre remboursement. */
export const noDelivery = () => isMarket() && window.KiwiConfig?.features?.payLivraison === false;
const HE = [[/^Acomptes$/g, 'Crédit clients'], [/^Paiements échelonnés$/g, 'Carnet'], [/\bdans Acomptes\b/g, 'dans Crédit clients'], [/\bouvre Acomptes\b/g, 'ouvre Crédit clients'],
  [/\bce qu’elle doit\b/g, 'ce qu’il doit'], [/\bqu’elle règle\b/g, 'qu’il règle'], [/\bqu’elle donne\b/g, 'qu’il donne'], [/\bElle ne doit que\b/g, 'Il ne doit que'],
  [/\bune cliente\b/g, 'un client'], [/\bUne cliente\b/g, 'Un client'], [/\bcette cliente\b/g, 'ce client'], [/\bCette cliente\b/g, 'Ce client'],
  [/\bde la cliente\b/g, 'du client'], [/\bà la cliente\b/g, 'au client'], [/\bla cliente attachée\b/g, 'le client attaché'], [/\b(l|L)a cliente n’est pas revenue\b/g, '$1e client n’est pas revenu'],
  [/\b(l|L)a cliente\b/g, '$1e client'], [/Nouvelle cliente\b/g, 'Nouveau client'], [/nouvelle cliente\b/g, 'nouveau client'],
  [/\b(t|T)outes les clientes\b/g, '$1ous les clients'], [/\b(a|A)ucune cliente choisie\b/g, '$1ucun client choisi'], [/\b(a|A)ucune cliente\b/g, '$1ucun client'], [/\b([cC])liente(s?)\b/g, '$1lient$2']];
export const sayClient = (s) => (/[cC]liente|Acomptes|échelonnés|qu’elle |Elle ne doit/.test(s) ? HE.reduce((t, [a, b]) => t.replace(a, b), s) : s);
let words = null;
/* Le carnet de clients (assets/clients-book) parle comme la caisse : son message, au
   même endroit et de la même couleur ; et sa note ne demande pas la « table habituelle ». */
const bookUi = { note: 'Préférences, ce que l’équipe doit savoir…',
  say: (msg, desc) => { const L = window.KiwiCaisseLang, t = (s) => (L && s ? L.tr(s) : s); if (!isMarket() || typeof window.KiwiCaisseToast !== 'function') return false;
    window.KiwiCaisseToast(t(msg), 2600, /requis|invalide|impossible|refus|au moins/i.test(msg) ? 'warn' : undefined, t(desc)); return true; } };
function startWords() {
  if (isMarket() && window.KiwiClients && !window.KiwiClients.ui) window.KiwiClients.ui = bookUi;
  if (words || typeof MutationObserver === 'undefined' || !document.body) return;
  const was = new Map(), french = () => !window.KiwiCaisseLang || window.KiwiCaisseLang.get() === 'fr';
  const text = (n) => { const v = n.nodeValue, w = sayClient(v); if (w !== v && !n.parentElement?.closest('[data-nolang]')) { was.set(n, { v, w }); n.nodeValue = w; } };
  const look = (n) => {
    if (n.nodeType === 3) { text(n); return; }
    if (n.nodeType !== 1) return;
    const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let t; while ((t = walk.nextNode())) text(t);
    [n, ...n.querySelectorAll('[placeholder*="cliente"],[aria-label*="cliente"]')].forEach((e) => ['placeholder', 'aria-label'].forEach((a) => { const v = e.getAttribute(a); if (v && sayClient(v) !== v) e.setAttribute(a, sayClient(v)); }));
  };
  words = new MutationObserver((list) => {
    if (!isMarket() || !french()) return;
    for (const n of was.keys()) if (!n.isConnected) was.delete(n);
    list.forEach((m) => { if (m.type === 'characterData') text(m.target); else m.addedNodes.forEach(look); });
  });
  words.observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('kiwi:langchange', () => { if (french()) { if (isMarket()) look(document.body); } else { was.forEach((o, n) => { if (n.nodeValue === o.w) n.nodeValue = o.v; }); was.clear(); } });
  if (isMarket() && french()) look(document.body);
}
const SOLD_IN = { l: 'L', kg: 'kg' };
const SMALL = { L: 'ml', kg: 'g' };
/* Au-delà, ce n'est plus une pesée ni un prix de petit supermarché : une douchette sans « Entrée » a tapé son code dans la case. */
const MAX_GRAMS = 500000, MAX_PRICE = 100000;
export const perUnit = (p) => (sellsByWeight(p) ? `<small class="mk-per"> / ${p.soldBy === 'l' ? 'L' : 'kg'}</small>` : '');

/* ───────────── la photo du rayon ───────────── */
let asked = false;
function pics(onReady) {
  if (window.KiwiStockPics) return window.KiwiStockPics;
  if (!asked) {
    asked = true;
    const link = document.querySelector('[data-caisse-lazy="stock-pics"]');
    if (link) {
      const s = document.createElement('script');
      s.src = link.getAttribute('href'); s.onload = () => onReady && onReady(); s.onerror = () => { asked = false; };
      document.head.appendChild(s);
    }
  }
  return null;
}
/* L'image d'un article sans photo, ou null pour laisser la boutique dessiner la
   sienne. Rien ne lui ressemble : ses initiales, jamais un cintre. */
export function marketArt(p, esc, onReady) {
  if (!isMarket()) return null;
  startWords();
  if (!p || typeof p !== 'object' || p.photo) return null;
  injectCss();
  const own = ourIcon(p, onReady); if (own) return `<img class="bq-product-photo mk-pic" src="${esc(own)}" alt="" loading="lazy" decoding="async" fetchpriority="low">`;
  const K = pics(onReady), key = K && !/^(biscuit|savon|nectar)/i.test(p.name || '') ? K.photoKey(p) : '';   // un paquet de biscuits au chocolat n'est pas une tablette
  if (key) return `<img class="bq-product-photo mk-pic" src="${esc(K.src(key))}" alt="" loading="lazy" decoding="async" fetchpriority="low">`;
  const w = String(p.name || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return `<span class="mk-ini" aria-hidden="true">${esc(((w[0] || '?')[0] + ((w[1] || '')[0] || '')).toUpperCase())}</span>`;
}

/* ───────────── la vente ─────────────
   d : { root, $, esc, fmtMAD, icons, toast, openVeil, closeVeil, state, P(), RAYONS(), merchantSlug,
         promoFor, sizesOf, ticketOwner, addToTicket, openSheet, render, attach(code), normal(code), scan: { on(fn), off(fn), next(code) } } */
let held = null;
/* Une fenêtre du supermarché est ouverte : assets/scan-wedge.js, l'autre écoute, lui laisse le scan. */
export const holdsScan = () => !!(held && held.isConnected && held.closest('.modal-veil.is-open'));
export function marketDesk(d) {
  startWords();
  const one = (p) => (p.colors || []).length <= 1 && d.sizesOf(p).length <= 1;

  /* Un article touché. Vrai : la vente l'a pris ; faux : la fiche boutique. */
  function tap(pid, size, color) {
    const p = d.P()[pid];
    if (!isMarket() || !p) return false;
    if (d.state.exchange) {
      if (!sellsByWeight(p)) return false;
      d.toast(tr('Un article au poids se vend sur un nouveau ticket'), undefined, 'warn');
      return true;
    }
    if (sellsByWeight(p)) { weigh(p, size, color); return true; }
    if (!size && !one(p)) return false;
    return d.addToTicket(pid, { size: size || d.sizesOf(p)[0], color: color || p.colors[0], qty: 1, remise: 0 }, { quiet: true, scanned: true }) !== false;
  }

  /* Pose une pesée sur le ticket (ou à la place de la ligne `edit`). */
  function putWeighed(p, grams, size, color, edit, asked) {
    const pid = weighedPid(p.id, p.soldBy, grams, p.price, asked), P = d.P();
    P[pid] = weighedProduct(pid, p);
    const t = d.state.ticket, old = edit == null ? null : t.lines[edit];
    const line = { pid, size: size || d.sizesOf(p)[0] || 'TU', color: color || (p.colors || [])[0] || 'unique', qty: old ? old.qty : 1, remise: old ? old.remise : 0, promo: null };
    const pr = d.promoFor(pid);
    if (pr) line.promo = { price: pr.price, badge: pr.badge, name: pr.promo.name, id: pr.promo.id };
    if (old) d.ticketOwner.replaceLine(t, edit, line); else d.ticketOwner.addLine(t, line);
    d.render();
    try { window.dispatchEvent(new CustomEvent('kiwi:sale-activity')); } catch (_) {}
  }

  /* La ligne d'une pesée, touchée sur le ticket : on corrige le poids. */
  function tapLine(i) {
    const ln = d.state.ticket && d.state.ticket.lines[i], k = ln && parseWeighed(ln.pid);
    const p = k && d.P()[k.of];
    if (!p) return false;
    weigh({ ...p, price: k.per, soldBy: k.unit }, ln.size, ln.color, { edit: i, grams: k.grams });
    return true;
  }

  /* Tant qu'une de ces fenêtres est ouverte, la douchette est à elle : l'article
     suivant scanné trop tôt s'écrivait dans le prix (« Pain » à 26 milliards) ou
     dans le poids. `undo` efface ce que la rafale a laissé. Fermée d'ailleurs que
     par sa croix, la fenêtre rend le code à la vente. */
  function sheet(html, undo) {
    injectCss();
    const el = d.$('#bq-approvem', d.root);
    if (!el) return null;
    el.innerHTML = `<button class="bq-modal-x" data-bq-close aria-label="${d.esc(tr('Fermer'))}"><i data-icon="close"></i></button><div class="odd-box mk-box">${html}</div>`;
    const box = el.querySelector('.mk-box');
    const scan = (code) => {
      if (held !== box || !holdsScan()) { d.scan.off(scan); d.scan.next(code); return; }
      if (undo) undo();
      d.toast(tr('Terminez la fenêtre ouverte avant de scanner'), undefined, 'warn');
    };
    held = box; d.scan.on(scan);
    const close = () => { d.scan.off(scan); el.onkeydown = null; d.closeVeil('#bq-approve-veil'); };
    el.querySelectorAll('[data-bq-close]').forEach((b) => { b.onclick = close; });
    d.openVeil('#bq-approve-veil');
    d.icons();
    return { el, close, q: (s) => el.querySelector(s) };
  }

  /* ── la pesée ── */
  function weigh(p, size, color, o) {
    const { esc, fmtMAD } = d, unit = SOLD_IN[p.soldBy] || SOLD_IN.kg, edit = o && o.edit != null ? o.edit : null;
    const promo = d.promoFor(p.id), per = promo ? promo.price : p.price;
    let mode = 'w', typed = o && o.grams ? String(o.grams) : '', keyAt = 0, before = null;
    const s = sheet(`
      <div class="odd-head"><span class="odd-ic"><i data-icon="scale"></i></span>
        <div><h3 class="modal-title">${esc(p.name)}</h3><p class="odd-sub">${fmtMAD(per)} / ${unit}</p></div></div>
      <div class="bq-seg mk-mode" data-lens-demo role="group" aria-label="${esc(tr('Mode de pesée'))}">
        <button type="button" class="bq-seg-it on" data-lens-item data-mk-mode="w">${esc(tr(unit === 'L' ? 'Volume' : 'Poids'))}</button>
        <button type="button" class="bq-seg-it" data-lens-item data-mk-mode="m">${esc(tr('Montant demandé'))}</button></div>
      <div class="odd-amount" aria-live="polite"><b id="mk-val">0</b><span id="mk-unit"></span></div>
      <p class="mk-eq" id="mk-eq"></p>
      <div class="mk-quick" id="mk-quick"></div>
      <div class="odd-pad" role="group" aria-label="${esc(tr('Pavé'))}">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map((k) => `<button type="button" data-mk-key="${k}"${k === 'del' ? ` aria-label="${esc(tr('Effacer'))}"` : ''}>${k === 'del' ? '<i data-icon="backspace"></i>' : k}</button>`).join('')}</div>
      ${edit != null && scaleMode() ? `<button type="button" class="mk-link" id="mk-relearn">${esc(tr('Changer la lecture des étiquettes de balance'))}</button>` : ''}
      <button type="button" class="bq-btn primary odd-add" id="mk-add" data-tap-once disabled></button>`, () => { if (before) { [typed, fresh] = before; paint(); } });
    if (!s) return;
    /* « 750 » se lit en grammes ; « 1,5 » et tout nombre à virgule, en kilos. */
    const num = () => Number(typed.replace(',', '.')) || 0;
    const grams = () => Math.min(9999999, mode === 'm' ? gramsFor(num(), per) : Math.round(typed.includes(',') ? num() * 1000 : num()));
    const asked = () => (mode === 'm' && !promo ? num() : 0);   // la somme demandée se paie telle quelle
    const paint = () => {
      const g = typed ? grams() : 0, sum = g ? asked() || weighedTotal(per * 100, g) : 0;
      s.q('#mk-val').textContent = typed || '0';
      s.q('#mk-unit').textContent = mode === 'm' ? fmtMAD(0).split(' ').pop() : typed.includes(',') ? unit : SMALL[unit];
      s.q('#mk-eq').textContent = g ? `${weightLabel(g, p.soldBy)} · ${fmtMAD(sum)}` : '';
      const ok = g > 0 && sum > 0 && g <= MAX_GRAMS, add = s.q('#mk-add'); add.disabled = !ok;
      add.textContent = ok ? `${tr(edit == null ? 'Ajouter au ticket' : 'Mettre à jour')} · ${fmtMAD(sum)}` : tr(mode === 'm' ? 'Tapez un montant' : 'Tapez un poids');
      s.q('#mk-quick').innerHTML = (mode === 'm' ? ['5', '10', '20', '50'] : ['250', '500', '1000', '2000']).map((v) =>
        `<button type="button" class="odd-chip${typed === v ? ' on' : ''}" data-mk-set="${v}">${mode === 'm' ? fmtMAD(+v) : +v < 1000 ? `${v} ${unit === 'L' ? 'ml' : 'g'}` : `${+v / 1000} ${unit}`}</button>`).join('');
    };
    const type = (k) => {
      if (k === 'del') typed = typed.slice(0, -1);
      else if (k === ',') { if (!typed.includes(',')) typed = (typed || '0') + ','; }
      else if (/^\d$/.test(k) && !/,\d{3}$/.test(typed) && typed.length < 7) typed = (typed === '0' ? '' : typed) + k;
      paint();
    };
    let fresh = !!typed;   // une correction : le premier chiffre remplace l'ancien poids
    const press = (k) => { if (fresh && k !== 'del') typed = ''; fresh = false; type(k); };
    s.el.onkeydown = (e) => {
      if (e.defaultPrevented) return;   // la fin d'un scan, déjà pris
      if (e.key.length === 1) { const now = Date.now(); if (now - keyAt > 120) before = [typed, fresh]; keyAt = now; }
      if (/^\d$/.test(e.key) || e.key === ',' || e.key === '.') { press(e.key === '.' ? ',' : e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { press('del'); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (!s.q('#mk-add').disabled) s.q('#mk-add').click(); }
    };
    s.q('.mk-box').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mkKey) press(b.dataset.mkKey);
      else if (b.dataset.mkSet) { typed = b.dataset.mkSet; fresh = true; paint(); }
      else if (b.dataset.mkMode) { mode = b.dataset.mkMode; typed = ''; fresh = false; s.el.querySelectorAll('[data-mk-mode]').forEach((x) => x.classList.toggle('on', x === b)); paint(); }
      else if (b.id === 'mk-relearn') { setScaleMode(''); b.remove(); d.toast(tr('La prochaine étiquette de balance vous demandera comment la lire')); }
      else if (b.id === 'mk-add') { const g = grams(), sum = asked(); if (!(g > 0)) return; s.close(); putWeighed(p, g, size, color, edit, sum); }
    };
    paint();
    try { s.q('.odd-pad button').focus({ preventScroll: true }); } catch (_) {}
  }

  /* ── la douchette ── */
  const scaleKey = () => 'kiwi:scaleLabels:v1:' + (d.merchantSlug() || 'local');
  const scaleMode = () => { try { return localStorage.getItem(scaleKey()) || ''; } catch (_) { return ''; } };
  const setScaleMode = (m) => { try { if (m) localStorage.setItem(scaleKey(), m); else localStorage.removeItem(scaleKey()); } catch (_) {} };

  /* Un code lu qui n'est à personne. Étiquette de balance d'abord, création ensuite. */
  function unknown(code) {
    if (!isMarket()) return false;
    const lab = scaleLabel(code), cat = window.KiwiBoutiqueCatalog;
    if (lab && cat) {
      let hit = null;
      for (const k of scaleKeys(lab)) { hit = cat.resolveScan(k) || cat.listProducts({}).map((p) => (p.sku && p.sku === k ? { pid: p.id } : null)).find(Boolean); if (hit) break; }
      const p = hit && d.P()[hit.pid];
      if (p && sellsByWeight(p) && lab.value > 0) {
        const grams = (m) => (m === 'price' ? gramsFor(lab.value / 100, p.price) : lab.value), printed = (m) => (m === 'price' ? lab.value / 100 : 0);
        const put = (m) => putWeighed(p, grams(m), hit.size, null, null, printed(m));
        const m = scaleMode();
        if (m) { put(m); return true; }
        const choice = (m2) => `<button type="button" class="mk-pick" data-mk-scale="${m2}"><b>${weightLabel(grams(m2), p.soldBy)}</b><span>${d.fmtMAD(printed(m2) || weighedTotal(p.price * 100, grams(m2)))}</span></button>`;
        const s = sheet(`<div class="odd-head"><span class="odd-ic"><i data-icon="scale"></i></span><div><h3 class="modal-title">${d.esc(p.name)}</h3>
          <p class="odd-sub">${d.esc(tr('Première étiquette de cette balance. Touchez la ligne qui correspond à l’étiquette, la caisse s’en souviendra.'))}</p></div></div>
          <div class="mk-picks">${choice('weight')}${choice('price')}</div>`);
        if (s) s.q('.mk-picks').onclick = (e) => { const b = e.target.closest('[data-mk-scale]'); if (!b) return; setScaleMode(b.dataset.mkScale); s.close(); put(b.dataset.mkScale); };
        return true;
      }
    }
    /* Le propriétaire a retiré ce droit (Équipe › Droits) : on rattache, on ne crée pas. */
    let may = null; try { may = window.KiwiStaffPerms?.can?.('catalog.till', window.KiwiStaff); } catch (_) {}
    if (may === false) return false;
    create(code, lab);
    return true;
  }

  /* ── un code inconnu : trois champs, et l'article se vend ── */
  function create(code, lab) {
    const { esc } = d, cats = d.RAYONS().filter((r) => r && r.id && !/^_/.test(String(r.id)));
    const s = sheet(`
      <div class="odd-head"><span class="odd-ic"><i data-icon="barcode_scanner"></i></span>
        <div><h3 class="modal-title">${esc(tr('Nouvel article'))}</h3><p class="odd-sub">${esc(tr('Ce code n’est pas encore dans l’inventaire.'))} <b class="mk-code">${esc(code)}</b></p><p class="odd-sub" id="mk-found" hidden></p></div></div>
      <label class="mk-f"><span>${esc(tr('Nom'))}</span><input class="odd-name" id="mk-name" maxlength="80" autocomplete="off"></label>
      <div class="bq-seg mk-mode" data-lens-demo role="group" aria-label="${esc(tr('Vendu'))}">
        <button type="button" class="bq-seg-it${lab ? '' : ' on'}" data-lens-item data-mk-by="">${esc(tr('À la pièce'))}</button>
        <button type="button" class="bq-seg-it${lab ? ' on' : ''}" data-lens-item data-mk-by="kg">${esc(tr('Au kilo'))}</button></div>
      <div class="mk-row"><label class="mk-f"><span id="mk-pl"></span><input class="odd-name" id="mk-price" inputmode="decimal" autocomplete="off"></label>
        <label class="mk-f"><span>${esc(tr('Prix d’achat (facultatif)'))}</span><input class="odd-name" id="mk-cost" inputmode="decimal" autocomplete="off"></label></div>
      ${cats.length ? `<label class="mk-f"><span>${esc(tr('Rayon'))}</span><select class="odd-name" id="mk-cat"><option value="">${esc(tr('Sans rayon'))}</option>${cats.map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`).join('')}</select></label>` : ''}
      <button type="button" class="bq-btn primary odd-add" id="mk-save" data-tap-once disabled>${esc(tr('Enregistrer et vendre'))}</button>
      <button type="button" class="mk-link" id="mk-attach">${esc(tr('C’est un article déjà dans l’inventaire'))}</button>`, () => sync());
    if (!s) return;
    let by = lab ? 'kg' : '';
    const money = (id) => { const v = s.q(id).value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : v === '' ? 0 : NaN; };
    const sync = () => {
      s.q('#mk-pl').textContent = tr(by ? 'Prix du kilo' : 'Prix de vente');
      s.q('#mk-save').disabled = !(s.q('#mk-name').value.trim() && money('#mk-price') > 0 && money('#mk-price') < MAX_PRICE && money('#mk-cost') >= 0 && money('#mk-cost') < MAX_PRICE);
    };
    s.q('.mk-box').addEventListener('input', sync);
    s.el.onkeydown = (e) => {
      if (e.defaultPrevented || e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      if (e.target.id === 'mk-name') s.q('#mk-price').focus(); else if (!s.q('#mk-save').disabled) s.q('#mk-save').click();
    };
    s.el.querySelectorAll('[data-mk-by]').forEach((b) => { b.onclick = () => { by = b.dataset.mkBy; s.el.querySelectorAll('[data-mk-by]').forEach((x) => x.classList.toggle('on', x === b)); sync(); }; });
    s.q('#mk-attach').onclick = () => { s.close(); d.attach(code); };
    s.q('#mk-save').onclick = () => {
      const cat = window.KiwiBoutiqueCatalog; if (!cat) return;
      const own = lab && by ? lab.item : code; let p = null, ok = false;
      cat.batch(() => {
        p = cat.addProduct({ name: s.q('#mk-name').value.trim(), categoryId: (s.q('#mk-cat') && s.q('#mk-cat').value) || null, kind: 'tu', priceMAD: money('#mk-price'), cost: money('#mk-cost'), soldBy: by });
        const ev = p && cat.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 0 });
        const r = ev && ev.variant ? cat.attachBarcode(ev.variant.id, own) : null;
        ok = !!(r && r.ok);
      });
      s.close();
      if (!ok) { d.toast(tr('Article créé, code-barres refusé'), 6000, 'warn', tr('Vérifiez le code dans l’inventaire.')); if (p) tap(p.id); return; }
      d.normal(code);
    };
    sync();
    /* Le nom proposé, si la base publique connaît ce code ; ce qui est déjà tapé reste. */
    if (!lab) lookupProduct(typeof d.merchantSlug === 'function' ? d.merchantSlug() : d.merchantSlug, code).then((r) => {
      const n = s.q('#mk-name'); if (!r || !r.found || !n || !n.isConnected || n.value.trim()) return;
      n.value = r.name; s.q('#mk-found').hidden = false; s.q('#mk-found').textContent = tr('Nom proposé par Open Food Facts. Vérifiez-le.'); sync();
      if (document.activeElement === n) s.q('#mk-price').focus({ preventScroll: true });
    });
    try { s.q('#mk-name').focus({ preventScroll: true }); } catch (_) {}
  }

  return { tap, tapLine, unknown, weigh };
}

function injectCss() {
  if (document.getElementById('bq-market-css')) return;
  const s = document.createElement('style');
  s.id = 'bq-market-css';
  s.textContent = `
  #kpr-kitchen:not(:has(:checked)){display:none}   /* imprimantes : pas de cuisine ici, sauf si ce poste en imprimait déjà */
  .mk-pic{object-fit:contain}
  .mk-ini{display:grid;place-items:center;width:100%;height:100%;min-height:36px;border-radius:14px;background:var(--k-accent-tint,#E2EFE8);color:var(--k-accent-ink,#0B6E4F);font:600 clamp(14px,1.5vw,22px)/1 var(--sans,inherit)}
  .mk-ret-say{flex:1 0 100%;margin:0;font-size:14px;line-height:1.4;color:var(--k-ink-2,#454B47)}
  .mk-per{font-size:.82em;font-weight:500;color:var(--k-ink-2,#454B47)}
  .mk-mode .bq-seg-it{flex:1;min-height:44px}
  .mk-box .odd-amount{padding:10px 12px}
  .mk-eq{margin:-4px 0 0;min-height:20px;text-align:center;font-size:14px;font-weight:600;font-feature-settings:"tnum" 1;color:var(--k-ink-2,#454B47)}
  .mk-quick{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.mk-quick .odd-chip{padding:0 6px}
  .mk-link{height:44px;border:0;background:none;color:var(--k-accent-ink,#0B6E4F);font:600 14px/1.3 var(--sans,inherit);cursor:pointer}
  .mk-f{display:flex;flex-direction:column;gap:6px;min-width:0;font-size:13px;font-weight:600;color:var(--k-ink-2,#454B47)}.mk-f .odd-name{width:100%;box-sizing:border-box}
  .mk-row{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:end}
  .mk-code{font-family:var(--mono,ui-monospace);font-weight:500;color:var(--k-ink-1,#0A0F0D)}
  .mk-picks{display:grid;gap:8px}
  .mk-pick{display:flex;justify-content:space-between;align-items:center;min-height:64px;padding:0 18px;border:0;border-radius:14px;background:var(--k-surface-2,#EFECE5);color:var(--k-ink-1,#0A0F0D);font:600 17px/1 var(--sans,inherit);font-feature-settings:"tnum" 1;cursor:pointer}
  .mk-pick:active{background:var(--k-surface-3,#E4E0D6)}`;
  document.head.appendChild(s);
}
export { basePid, isWeighed, weighedPromo };
