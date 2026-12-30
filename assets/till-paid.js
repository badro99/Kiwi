/* Kiwi · AVEC QUOI ON PAIE UNE DÉPENSE · assets/till-paid.js
 * ---------------------------------------------------------------------------
 * Supermarché, 30 déc. 2026 : une dépense notée à la caisse ne sort pas toujours
 * du tiroir. Le livreur est payé par virement, par chèque, avec l'argent du
 * coffre ou celui du patron, et le plus souvent dans quinze ou trente jours.
 *
 * Ce module tient, pour la feuille « Mouvement de caisse » (pos-maison/cash-moves.js) :
 *   · la rangée « Payé avec » et ses deux suites (dans combien de jours, et ce
 *     que l'argent règle : la livraison du jour ou une ancienne facture) ;
 *   · la file d'envoi de tout ce qui ne touche pas au tiroir. Une dépense hors
 *     tiroir n'entre JAMAIS dans `shift.moves` : l'attendu de la clôture ne la
 *     voit pas. Elle part à /api/till-payees (functions/api/_till-paid.js), et
 *     attend sur l'appareil, par magasin, quand le réseau manque. */

export const DRAWER = 'drawer';
export const SOURCES = [DRAWER, 'safe', 'own', 'card', 'transfer', 'cheque', 'later'];
export const SOURCE_ICON = { drawer: 'point_of_sale', safe: 'lock', own: 'account_balance_wallet', card: 'credit_card', transfer: 'sync_alt', cheque: 'edit_note', later: 'schedule' };
/* Les catégories de marchandise : un fournisseur s'y nomme (_till-paid.js › GOODS_CATEGORIES). */
export const GOODS = ['supplier', 'produce', 'meat', 'grocery', 'drinks', 'packaging', 'hygiene'];
export const DUE_DAYS = [7, 15, 30, 60];

const WORDS = {
  with: ['Payé avec', 'Paid with', 'الأداء بـ'],
  drawer: ['Caisse', 'Till', 'الصندوق'], safe: ['Coffre', 'Safe', 'الخزنة'], own: ['Argent perso', 'Own money', 'فلوس خاصة'],
  card: ['Carte', 'Card', 'بطاقة'], transfer: ['Virement', 'Transfer', 'تحويل'], cheque: ['Chèque', 'Cheque', 'شيك'], later: ['À payer plus tard', 'Pay later', 'الأداء من بعد'],
  drawerNote: ['Retiré de la caisse, compté à la clôture', 'Taken from the till, counted at closing', 'يُسحب من الصندوق ويُحسب عند الإغلاق'],
  offNote: ['La caisse ne bouge pas', 'The till does not change', 'الصندوق ما كيتبدلش'],
  laterNote: ['Rien ne sort aujourd’hui, le fournisseur attend son paiement', 'Nothing is paid today, the supplier is owed', 'ما كيخرج والو اليوم، المورد كيتسنى الأداء'],
  when: ['À payer dans', 'Due in', 'الأداء خلال'], days: ['{n} jours', '{n} days', '{n} يوم'],
  what: ['Ce que ça règle', 'What it pays', 'شنو كيخلص'],
  today: ['La livraison du jour', 'Today’s delivery', 'سلعة اليوم'], old: ['Une ancienne facture', 'An older bill', 'فاتورة قديمة'],
  needSupplier: ['Choisissez le fournisseur à payer plus tard', 'Pick the supplier you will pay later', 'اختار المورد اللي غادي يتخلص من بعد'],
  off: ['hors caisse', 'not from the till', 'خارج الصندوق'], waiting: ['en attente de réseau', 'waiting for network', 'في انتظار الشبكة'], refused: ['non enregistré, à refaire', 'not saved, do it again', 'ما تسجلش، عاودها'],
  staffOff: ['Noté dans Dépenses, pas déduit de sa paie', 'Kept in Expenses, not taken off their pay', 'مسجل فالمصاريف، ما كيتخصمش من الأجرة'],
  newSupplier: ['Nouveau : sa fiche fournisseur est créée', 'New: their supplier card is created', 'جديد: غادي تتصاوب ليه بطاقة مورد'],
  before: ['avant le', 'by', 'قبل'],
};
const at = (l) => (l === 'en' ? 1 : l === 'ar' ? 2 : 0);
export const pt = (k, l) => (WORDS[k] ? WORDS[k][at(l)] : '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.tp{flex:1 0 100%;min-width:0;display:flex;flex-direction:column;gap:8px;margin:0 0 12px}
.tp[hidden]{display:none}
.tp-k{font-size:12px;font-weight:600;color:var(--ink-3,#555);margin:0}
.tp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.tp-b{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:8px 10px;border-radius:14px;border:1px solid var(--line,#e4e1da);
  background:var(--surface,#fbfaf7);color:var(--ink,#0a0f0d);font-family:inherit;font-size:13px;font-weight:600;line-height:1.2;text-align:center;cursor:pointer;transition:background 150ms,border-color 150ms}
.tp-b svg,.tp-b i{flex:0 0 20px;width:20px;height:20px;color:var(--forest,#0b6e4f);fill:currentColor}
.tp-b:hover{background:var(--paper-mute,#f1efe9)}
.tp-b:focus-visible{outline:2px solid var(--forest,#0b6e4f);outline-offset:2px}
.tp-b[aria-pressed="true"]{border-color:var(--forest,#0b6e4f);box-shadow:inset 0 0 0 1px var(--forest,#0b6e4f);background:color-mix(in srgb,var(--forest,#0b6e4f) 10%,var(--surface,#fbfaf7))}
.tp-b.is-wide{grid-column:span 2}
.tp-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.tp-days{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:8px}
.tp-note{font-size:12px;line-height:1.35;color:var(--ink-3,#555);margin:0}
@media (max-width:420px){.tp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
function style(doc) {
  if (!doc || doc.getElementById('tp-style')) return;
  const s = doc.createElement('style'); s.id = 'tp-style'; s.append(doc.createTextNode(CSS)); (doc.head || doc.documentElement).appendChild(s);
}
const icons = () => { try { const w = globalThis.window; if (w && w.lucide && w.lucide.createIcons) w.lucide.createIcons(); } catch (_) {} };
export const dueDay = (days, now = Date.now()) => new Date(now + days * 86400000);

/* La rangée dans `top`, sa suite dans `more` (sous le choix de la catégorie).
   o : { lang(), onChange(source) }. Rend { source, read(supplier), sync(ctx) }. */
export function mountPaid(top, more, o) {
  style(top.ownerDocument);
  let source = o.source || DRAWER, days = null, goods = true, who = null;
  const terms = () => (who && Number(who.termsDays) > 0 ? Number(who.termsDays) : 30);
  const note = (l) => pt(source === DRAWER ? 'drawerNote' : source === 'later' ? 'laterNote' : 'offNote', l);
  const paintTop = () => {
    const l = o.lang();
    top.innerHTML = `<p class="tp-k" data-nolang>${esc(pt('with', l))}</p><div class="tp-grid" role="group" aria-label="${esc(pt('with', l))}">${SOURCES.map((s) =>
      `<button type="button" class="tp-b${s === 'later' ? ' is-wide' : ''}" data-paid="${s}" aria-pressed="${s === source}" data-nolang><i data-icon="${SOURCE_ICON[s]}" aria-hidden="true"></i><span>${esc(pt(s, l))}</span></button>`).join('')}</div>
      <p class="tp-note" data-nolang aria-live="polite">${esc(note(l))}</p>`;
    icons();
  };
  const paintMore = () => {
    const l = o.lang();
    more.hidden = !(source === 'later' || who);
    if (more.hidden) { more.innerHTML = ''; return; }
    if (source === 'later') {
      const pick = days == null ? terms() : days, list = [...new Set([...DUE_DAYS, terms()])].sort((a, b) => a - b);
      const d = dueDay(pick), on = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      more.innerHTML = `<p class="tp-k" data-nolang>${esc(pt('when', l))}</p><div class="tp-days" role="group" aria-label="${esc(pt('when', l))}">${list.map((n) =>
        `<button type="button" class="tp-b" data-paid-days="${n}" aria-pressed="${n === pick}" data-nolang>${esc(pt('days', l).replace('{n}', n))}</button>`).join('')}</div><p class="tp-note" data-nolang>${esc(`${pt('before', l)} ${on}`)}</p>`;
    } else {
      more.innerHTML = `<p class="tp-k" data-nolang>${esc(pt('what', l))}</p><div class="tp-two" role="group" aria-label="${esc(pt('what', l))}">${[['today', true], ['old', false]].map(([k, v]) =>
        `<button type="button" class="tp-b" data-paid-goods="${v ? 1 : 0}" aria-pressed="${v === goods}" data-nolang>${esc(pt(k, l))}</button>`).join('')}</div>`;
    }
  };
  top.onclick = (e) => {
    const b = e.target.closest('[data-paid]'); if (!b || b.dataset.paid === source) return;
    source = b.dataset.paid; paintTop(); paintMore(); if (o.onChange) o.onChange(source);
    const again = top.querySelector(`[data-paid="${source}"]`); if (again) again.focus({ preventScroll: true });
  };
  more.onclick = (e) => {
    const d = e.target.closest('[data-paid-days]'), g = e.target.closest('[data-paid-goods]');
    if (d) days = Number(d.dataset.paidDays); else if (g) goods = g.dataset.paidGoods === '1'; else return;
    paintMore();
  };
  paintTop(); paintMore();
  return {
    get source() { return source; },
    /* Le fournisseur nommé dans la grille : ses conditions choisissent le délai. */
    supplier(x) { const was = who && who.id; who = x || null; if ((who && who.id) !== was) days = null; paintMore(); },
    read() { return { source, days: source === 'later' ? (days == null ? terms() : days) : null, goods }; },
  };
}

/* ───────────── la file d'envoi ───────────── */
const KEY = (m) => 'kiwi:tillPaid:v1:' + m;
const merchantOf = () => { try { const s = globalThis.window.KiwiCashSessions; return s ? String(s.status().merchant || '') : ''; } catch (_) { return ''; } };
export function readQueue(m) { try { const v = JSON.parse(globalThis.localStorage.getItem(KEY(m)) || '[]'); return Array.isArray(v) ? v.filter((x) => x && x.id) : []; } catch (_) { return []; } }
function writeQueue(m, list) { try { globalThis.localStorage.setItem(KEY(m), JSON.stringify(list.slice(-300))); return true; } catch (_) { return false; } }
/* « waiting », « refused », ou '' quand le serveur l'a. */
export function paidState(m, id) { const x = readQueue(m || merchantOf()).find((r) => r.id === id); return !x ? '' : x.refused ? 'refused' : 'waiting'; }
export const newPaidId = () => { const a = new Uint8Array(9); globalThis.crypto.getRandomValues(a); return 'tp' + Date.now().toString(36) + Array.from(a, (x) => (x % 36).toString(36)).join(''); };

let busy = null;
export function flushPaid(m = merchantOf()) {
  if (!m) return Promise.resolve(false);
  if (busy) return busy;
  busy = (async () => {
    for (const row of readQueue(m).filter((r) => !r.refused)) {
      let res = null;
      try { res = await globalThis.fetch('/api/till-payees', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...row, merchant: m, action: 'paid' }) }); } catch (_) { return false; }
      /* Une saisie que le serveur n'acceptera jamais ne bloque pas les suivantes : elle reste, marquée. */
      const dead = res.status === 400 || res.status === 409;
      if (!res.ok && !dead) return false;
      const rest = readQueue(m);
      writeQueue(m, dead ? rest.map((r) => (r.id === row.id ? { ...r, refused: 1 } : r)) : rest.filter((r) => r.id !== row.id));
    }
    return true;
  })().finally(() => { busy = null; });
  return busy;
}
/* Garde d'abord, envoie ensuite. false : l'appareil n'a pas pu la garder. */
export function sendPaid(entry, m = merchantOf()) {
  if (!m) return false;
  let proofs = null;
  try { const P = globalThis.window.KiwiCaissePairing; proofs = P && typeof P.permsProofs === 'function' ? P.permsProofs() : null; } catch (_) {}
  const list = readQueue(m);
  if (!writeQueue(m, list.concat([{ ...entry, ...(proofs || {}) }]))) return false;
  flushPaid(m);
  return true;
}
try {
  if (globalThis.window && globalThis.window.addEventListener && globalThis.document) {
    globalThis.window.addEventListener('online', () => { flushPaid(); });
    const soon = setTimeout(() => { flushPaid(); }, 8000), each = setInterval(() => { const m = merchantOf(); if (m && readQueue(m).some((r) => !r.refused)) flushPaid(m); }, 60000);
    [soon, each].forEach((t) => { if (t && typeof t.unref === 'function') t.unref(); });
  }
} catch (_) {}
