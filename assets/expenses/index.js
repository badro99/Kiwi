/* Kiwi · DÉPENSES · le registre du patron (Pasta Corner, 17 nov. 2026).
 * ---------------------------------------------------------------------------
 * Le patron voit ce qui est entré, ce qui est sorti et ce qui reste, mois par
 * mois ; il ajoute une dépense à la main ou en photographiant le ticket, et
 * ce que l'équipe a sorti du tiroir arrive ici tout seul, classé d'après son
 * motif, prêt à être complété.
 *
 *   · le document `expenses` (KiwiStore, copie serveur via cloud-doc.js) tient
 *     les dépenses saisies ; fusion par ligne, la plus récente gagne, une
 *     suppression est une pierre tombale (engine.js › mergeDocs) ;
 *   · /api/expenses/summary rend les ventes par journée commerciale et les
 *     retraits du tiroir du mois ; sans réseau la page montre ce qu'elle a ;
 *   · /api/expenses/receipt garde la photo du ticket, privée ;
 *   · /api/ai/expense-ocr lit le ticket (modèles gratuits, quota du jour).
 *
 * Interrupteur par commerçant, éteint par défaut (merchant-config.js ›
 * optInOff) ; menu réservé au patron (dashboard.html). Ouvert par
 * Kiwi.handlers['nav-expenses'], rendu par Kiwi.appPage comme les autres
 * pages pleines. Logique pure dans engine.js, rendu dans view.js, fiche dans
 * sheet.js, mots dans strings.js, style dans style.js. */
import * as E from './engine.js?v=19';
import { tr } from './strings.js?v=13';
import { pageHtml, emptyHtml, loadingHtml, listHtml, actionsHtml, monthLabel, lineOf } from './view.js?v=24';
import { openSheet, shrinkPhoto } from './sheet.js?v=40';
import * as R from './range.js?v=1';
import { ensureStyle } from './style.js?v=9';

const ZONE = 'Africa/Casablanca';
const CUTOFF_H = 5;

const S = {
  month: '',
  range: null,              // supermarché : { kind, from, to } ; null = le mois. Jamais gardé d'une visite à l'autre
  filter: { cat: '', day: '', q: '' },
  kept: new Map(),          // établissement|mois → { at, off, cents } : ce qui reste, lu dans le rapport
  summaries: new Map(),     // mois → { status: 'loading' | 'ok' | 'error' | 'none', data }
  zone: ZONE,
  cutoff: CUTOFF_H,
  view: null,
};
let store = null;

function getStore() {
  if (!store && window.KiwiStore && window.KiwiStore.define) {
    store = window.KiwiStore.define('expenses', {
      cloud: 'expenses',
      blank: () => ({ list: [] }),
      merge: E.mergeDocs,
      isEmpty: (d) => !(d && Array.isArray(d.list) && d.list.length),
    });
    try { store.subscribe(() => { schedule(); window.dispatchEvent(new CustomEvent('kiwi:expenses-changed')); }); } catch (_) { /* pas d'abonnement : rendu explicite */ }
  }
  return store;
}
const doc = () => { const s = getStore(); return E.normalize((s && s.get()) || { list: [] }); };
const merchant = () => { try { return (window.KiwiStore && window.KiwiStore.slugFor && window.KiwiStore.slugFor()) || ''; } catch (_) { return ''; } };
/* La page est « là » quand elle est à l'écran, pas seulement dans le DOM : une
   autre page la cache sans l'enlever, et un repeint y ramenait (24 déc. 2026). */
const onPage = () => window.Kiwi?.activePage === 'expenses' && !!document.querySelector('.dash-genpage .xp');

/* La journée commerciale : l'heure du commerce moins la coupure (05:00). */
function businessToday() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: S.zone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(Date.now() - S.cutoff * 3600 * 1000));
  } catch (_) { return new Date(Date.now() - S.cutoff * 3600 * 1000).toISOString().slice(0, 10); }
}

function fixedInputs() {
  try {
    const K = window.KiwiCharges;
    if (!K || !K.configured || !K.configured()) return {};
    const m = K.monthly() || {};
    const charges = Object.entries(m.byCat || {}).map(([c, mad]) => ({ category: E.CHARGE_CAT[c] || 'other', monthlyCents: Math.round(Number(mad) * 100) }))
      .filter((c) => c.monthlyCents > 0);
    const staff = m.staff && Number(m.staff.total) > 0 ? { monthlyCents: Math.round(Number(m.staff.total) * 100) } : null;
    return { charges, salaries: staff, share: K.monthSoFar ? K.monthSoFar() : null };
  } catch (_) { return {}; }
}

/* Les charges fixes et le seuil (charges.js) : leur panneau vit ici, sur le
   mois en cours. Une charge enregistrée redessine la page. */
let chargesBound = false;
/* Le seuil relit six mois de ventes : fait d'un trait à l'ouverture, il figeait la page une demi-seconde, et plus chez
   un gros commerce. La page se pose d'abord ; chaque période est lue ensuite, une par une, quand l'écran est libre.
   Ce qui a été lu reste affiché pendant qu'on le relit à la visite suivante. */
const read = new Map();
let since = 0, reading = false;
/* Une longue période (six mois) est lue par tranches de huit jours (un mois d'un trait coûtait trois images à un téléphone lent), une par temps libre, puis recollée : les listes à la suite,
   les montants ajoutés. Chaque vente y retrouve ses lignes (l0). */
const SLICE = 8 * 864e5;
function joined(a, b) {
  if (!a || !b) return a || b;
  const at = a.lines.length, out = { ...a, to: b.to };
  for (const k of Object.keys(b)) if (k !== 'from' && k !== 'to') { if (Array.isArray(b[k])) out[k] = a[k].concat(b[k]); else if (typeof b[k] === 'number') out[k] = a[k] + b[k]; }
  for (let i = a.sales.length; i < out.sales.length; i++) out.sales[i] = { ...out.sales[i], l0: out.sales[i].l0 + at };
  return out;
}
function ledgers(K) {
  const vid = window.KiwiStore?.currentVenue?.() || '', want = new Map();
  const of = (from, to) => {
    const k = [vid, from, Date.now() - to < 120000 ? 'now' : to].join('|'), hit = read.get(k);
    if (!hit || hit.at < since) want.set(k, [from, to]);
    return hit ? hit.L : null;
  };
  const go = () => {
    if (reading || !want.size) return;
    reading = true;
    const L = [...want], idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 1200 }) : (f) => setTimeout(f, 40);
    const step = () => {
      if (!onPage() || !L.length) { reading = false; if (onPage()) swap(K); return; }
      const [k, [from, to], had] = L.shift(), end = Math.min(to, from + SLICE); let out = null;
      try { out = joined(had, K.ledger(from, end)); } catch (_) {}
      if (out && end < to) { L.unshift([k, [end, to], out]); idle(step); return; }
      read.set(k, { L: out, at: Date.now() });
      while (read.size > 12) read.delete(read.keys().next().value);
      idle(step);
    };
    setTimeout(() => idle(step), 700);
  };
  return { of, go, missing: () => [...want.keys()].some((k) => !read.has(k)) };
}
/* Seule la carte du seuil change : la page entière redessinée sous le doigt avalerait un appui en cours. */
function swap(K) {
  const old = document.querySelector('.xp [data-charges-breakeven]');
  if (!old) return;
  const R = ledgers(K), html = K.breakEvenPanel(R.of);
  R.go();
  if (R.missing()) return;
  const t = document.createElement('template');
  t.innerHTML = html;
  if (t.content.firstElementChild) old.replaceWith(t.content.firstElementChild);
}
function chargesPanel(view) {
  try {
    const K = window.KiwiCharges;
    if (!K || !K.panel) return '';
    if (!chargesBound && K.subscribe) { K.subscribe(() => { rereadKept(); schedule(); }); chargesBound = true; }
    const after = view && view.fixed && view.keep && view.keep.cents != null ? view.keep.cents / 100 : null, R = ledgers(K), html = K.panel({ after, ledgerFor: R.of });
    R.go();
    return R.missing() ? K.panel({ after, waiting: true }) : html;
  } catch (_) { return ''; }
}

/* « Il vous reste » vient du rapport du mois : lui seul connaît le coût de ce
   qui a été vendu. Encaissé moins les dépenses saisies annonçait trop (29 déc.
   2026). Sans prix d'achat, loyer et salaires sont retirés et la page le dit. */
const period = () => (S.range ? S.range.from + '/' + S.range.to : S.month);
const inView = (month) => (S.range ? R.monthsOf(S.range).includes(month) : S.month === month);
const keptKey = (span) => merchant() + '|' + span;
async function loadKept(month) {
  const slug = merchant(), key = keptKey(month), today = businessToday(), two = month.includes('/') ? month.split('/') : null;
  if (!slug) return;
  const had = S.kept.get(key);
  if (had && had.at && Date.now() - had.at < 60000) return;
  S.kept.set(key, { ...(had || { wait: true }), at: Date.now() });
  const end = two ? two[1] : month === today.slice(0, 7) ? today : new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);
  let d = null;
  try {
    const r = await fetch('/api/reports?' + new URLSearchParams({ merchant: slug, report: 'summary', site: slug, from: two ? two[0] : month + '-01', to: end }),
      { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    d = r.ok ? await r.json() : null;
  } catch (_) { /* sans réseau : le repli ci-dessous */ }
  const cents = E.keptCents(d);
  S.kept.set(key, { at: Date.now(), cents: cents == null && !d && had ? had.cents : cents, note: d && d.money && Number(d.money.fixed) > 0 ? 'keptAll' : 'keptNoRent' });
  if (period() === month && onPage()) schedule();
}
/* Une dépense ou une charge vient de changer : on relit une fois le document parti. */
let rereading = 0;
function rereadKept() {
  clearTimeout(rereading);
  rereading = setTimeout(() => { const had = S.kept.get(keptKey(period())); if (had) had.at = 0; if (onPage()) loadKept(period()); }, 2500);
}
function keep(view) {
  const k = S.kept.get(keptKey(period()));
  if (merchant() && (!k || k.wait)) return { cents: null, note: '' };
  if (k && k.cents != null) return { cents: k.cents, note: k.note };
  /* Des achats saisis en dépenses sont déjà retirés : dire « sans la marchandise » serait faux (30 déc. 2026). */
  const bought = view.byCategory.some((c) => c.cents > 0 && E.GOODS_CATS.includes(c.category));
  return { cents: view.fixed ? view.fixed.afterFixedCents : view.leftCents, note: view.fixed ? (bought ? 'keptBought' : 'keptNoGoods') : bought ? 'keptBoughtOnly' : 'keptNeither' };
}

/* La démo n'a pas de caisse : assets/sky/sample.js lui prête les ventes de son accueil, jour par jour. */
let sample = null;
window.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'expenses', take: (f) => { sample = f; } } }));

async function loadSummary(month, quiet) {
  if (!S.range) loadKept(month);
  const lent = sample && sample(month);
  if (lent) { S.summaries.set(month, { status: 'ok', data: lent }); if (!quiet && inView(month) && onPage()) render(); return; }
  const slug = merchant();
  if (!slug) { S.summaries.set(month, { status: 'none', data: null }); return; }
  const prev = S.summaries.get(month);
  S.summaries.set(month, { status: prev && prev.data ? 'ok' : 'loading', data: prev ? prev.data : null });
  try {
    const r = await fetch(`/api/expenses/summary?merchant=${encodeURIComponent(slug)}&month=${encodeURIComponent(month)}`,
      { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const j = r.ok ? await r.json() : null;
    if (!j || !j.ok) throw new Error('summary ' + r.status);
    if (j.zone) S.zone = j.zone;
    if (Number.isFinite(Number(j.cutoff))) S.cutoff = Number(j.cutoff);
    S.summaries.set(month, { status: 'ok', data: { salesDays: j.salesDays || [], cashOuts: j.cashOuts || [], stockPayments: j.stockPayments || [], staff: j.staff || [] } });
  } catch (_) {
    const had = S.summaries.get(month);
    S.summaries.set(month, { status: 'error', data: had ? had.data : null });
  }
  if (inView(month) && onPage()) render();
}

/* Une période relit chaque mois qu'elle touche ; ce qui est déjà là s'affiche tout de suite. */
function setRange(r) {
  S.range = r; S.filter.day = '';
  if (r) { loadKept(period()); R.monthsOf(r).forEach((m) => loadSummary(m)); } else loadSummary(S.month);
  render({ enter: true });
}
const summaryOf = (m) => S.summaries.get(m) || { status: merchant() ? 'loading' : 'none', data: null };
function rangeSummary(r) {
  const L = R.monthsOf(r).map(summaryOf), has = (s) => L.some((x) => x.status === s);
  return { status: L.some((x) => x.status === 'loading' && !x.data) ? 'loading' : has('error') ? 'error' : L[0].status, parts: L.map((x) => x.data), data: { cashOuts: L.flatMap((x) => (x.data && x.data.cashOuts) || []) } };
}

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; if (onPage()) render(); });
}

function render(opts) {
  const K = window.Kiwi;
  if (!K || !K.appPage) return;
  ensureStyle();
  const today = businessToday();
  if (!S.month) S.month = today.slice(0, 7);
  if (S.range && shopType() !== 'epicerie') S.range = null;
  const rg = S.range, sum = rg ? rangeSummary(rg) : summaryOf(S.month);
  const data = sum.data || { salesDays: [], cashOuts: [] };
  const list = doc().list;
  const view = rg ? R.rangeView(rg, { expenses: list, parts: sum.parts }) : E.monthView({
    month: S.month, today, expenses: list, cashOuts: data.cashOuts, stockPayments: data.stockPayments, salesDays: data.salesDays, staff: data.staff,
    ...(S.month === today.slice(0, 7) ? fixedInputs() : {}),
  });
  view.keep = keep(view);
  S.view = view;
  const uncounted = E.uncountedCashOuts(data.cashOuts).filter((e) => (rg ? e.date >= rg.from && e.date <= rg.to : e.date.slice(0, 7) === S.month));
  const firstUse = !rg && sum.status !== 'loading' && !view.rows.length && !list.some((r) => !r.deleted)
    && !uncounted.length && view.inCents <= 0;
  const m = {
    month: S.month, today, view, uncounted, status: sum.status, filter: S.filter,
    enter: !!(opts && opts.enter), canNext: S.month < today.slice(0, 7),
    range: rg, period: shopType() === 'epicerie' ? R.barHtml(rg, today) : '', axis: rg ? R.axis(rg) : null,
    charges: !rg && S.month === today.slice(0, 7) ? chargesPanel(view) : '',
  };
  /* Un rafraîchissement (copie d'un autre appareil, caisse relue) ne doit
     pas arracher la recherche des doigts de celui qui tape. */
  const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('.xp [data-xp-search]')
    ? { start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : null;
  const r = K.appPage('expenses', { title: tr('title'), subtitle: contextLine(view), actions: firstUse ? '' : actionsHtml(), body: sum.status === 'loading' ? loadingHtml(m) : firstUse ? emptyHtml(m) : pageHtml(m) });
  if (r && r.el) {
    bind(r.el);
    const search = typing && r.el.querySelector('[data-xp-search]');
    if (search) { search.focus({ preventScroll: true }); try { search.setSelectionRange(typing.start, typing.end); } catch (_) {} }
  }
}

/* Un supermarché vit sous le type « boutique », sous-métier « epicerie » : ses achats de marchandise gardent leurs catégories. */
const shopType = () => (window.KiwiVenue?.getCurrentVenueData?.()?.subtype === 'epicerie' ? 'epicerie' : window.KiwiVenue?.getVenueType?.() || '');
/* L'établissement, puis le mois et ce qu'il contient : des faits, pas une devise. */
function contextLine(view) {
  const n = view.rows.length;
  const where = window.KiwiVenue?.getCurrentVenueData?.()?.name || '';
  return [where, S.range ? R.label(S.range) : monthLabel(S.month), n ? (n === 1 ? tr('count1') : tr('countN', { n })) : ''].filter(Boolean).join(' · ');
}

function shiftMonth(month, by) {
  const [y, mo] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/* Les fiches fournisseurs du grand livre (/api/suppliers) se proposent aussi :
   une dépense qui en nomme une s'inscrit à son relevé (linkSupplier). */
let ledgerNames = null;
function loadLedgerNames() {
  const slug = merchant();
  if (ledgerNames || !slug) return;
  ledgerNames = [];
  fetch('/api/suppliers?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { ledgerNames = ((j && j.suppliers) || []).map((x) => String(x.name || '')).filter(Boolean); })
    .catch(() => {});
}
function linkSupplier(row, deleted) {
  const slug = merchant();
  if (!slug || !row || !row.id) return;
  fetch('/api/suppliers/expense', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ merchant: slug, expenseId: row.id, supplier: row.supplier || '', amountCents: row.amountCents, date: row.date,
      method: row.method, note: row.note || '', version: row.updatedAt || 0, deleted: !!(deleted || row.deleted) }) }).catch(() => {});
}

function suppliers() {
  loadLedgerNames();
  const seen = new Map();
  (ledgerNames || []).forEach((n) => { const k = n.toLowerCase(); if (!seen.has(k)) seen.set(k, n); });
  doc().list.filter((r) => !r.deleted && r.supplier).sort((a, b) => b.updatedAt - a.updatedAt)
    .forEach((r) => { const k = r.supplier.toLowerCase(); if (!seen.has(k)) seen.set(k, r.supplier); });
  return [...seen.values()];
}

function receiptUrl(id) {
  const slug = merchant();
  return slug && !String(id).startsWith('smp-') ? `/api/expenses/receipt?merchant=${encodeURIComponent(slug)}&id=${encodeURIComponent(id)}` : '';
}

function upsert(row) {
  const d = doc();
  const i = d.list.findIndex((r) => r.id === row.id);
  if (i >= 0) d.list[i] = row; else d.list.push(row);
  getStore().set(d);
  rereadKept();
  schedule();
}

async function uploadReceipt(row, photo) {
  const url = receiptUrl(row.id);
  if (!url || !photo) return;
  try {
    /* Décodée ici plutôt que par fetch(data:) : la politique de contenu du
       tableau de bord peut refuser une connexion vers data:. */
    const bin = atob(String(photo).split(',')[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
    const j = r.ok ? await r.json() : null;
    if (!j || !j.ok) throw new Error('receipt ' + r.status);
    const cur = doc().list.find((x) => x.id === row.id && !x.deleted);
    if (cur) upsert({ ...cur, receiptKey: j.key, updatedAt: E.nextStamp(cur.updatedAt) });
  } catch (_) {
    try { window.Kiwi.toast(tr('photoFailed'), { type: 'warn' }); } catch (_e) { /* pas de toast */ }
  }
}

const callbacks = {
  onSave(row, extra) {
    upsert(row);
    linkSupplier(row, false);
    try { window.Kiwi.toast(tr('saved'), { type: 'success' }); } catch (_) {}
    if (extra && extra.photo) uploadReceipt(row, extra.photo);
  },
  onDelete(row) {
    upsert(row);
    linkSupplier(row, true);
    /* La photo part avec la dépense ; un échec la laisse, sans gêner la suppression. */
    const url = row.receiptKey ? receiptUrl(row.id) : '';
    if (url) fetch(url, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    try { window.Kiwi.toast(tr('deleted'), { type: 'success' }); } catch (_) {}
  },
};

function openRow(id) {
  const shown = (S.view && S.view.rows) || [];
  const r = shown.find((x) => x.id === id);
  if (!r) return;
  /* Un paiement fait dans Stock s'ouvre chez son fournisseur : une seule copie, un seul endroit où la corriger. */
  if (r.source === 'stock') {
    try { window.Kiwi.toast(tr('stockHint'), { type: 'info' }); window.Kiwi.handlers['nav-fournisseurs'](); } catch (_) {}
    return;
  }
  if (r.source === 'till' && r.guessed) {
    openSheet({ shopType: shopType(), mode: 'complete', row: r, today: businessToday(), suppliers: suppliers() }, callbacks);
    return;
  }
  const stored = doc().list.find((x) => x.id === id) || r;
  openSheet({ shopType: shopType(), mode: 'edit', row: stored, today: businessToday(), suppliers: suppliers(), receiptUrl: stored.receiptKey ? receiptUrl(id) : '' }, callbacks);
}

/* Ce que le mois affiché contient, sans filtre, et le mois d'avant quand on le demande (assets/sky/spend.js). */
window.addEventListener('kiwi:expense-month', (e) => {
  const d = e.detail, prev = S.month && shiftMonth(S.month, -1);
  if (!d || !S.view) return;
  Object.assign(d, { month: period(), days: S.range ? R.daysOf(S.range) : null, today: businessToday(), open: openRow, rows: () => S.view.rows.map(lineOf), async before(take) {
    if (S.range) { take(null, prev); return; }   // des dates choisies ne se comparent pas à un mois
    if (!S.summaries.get(prev)?.data) await loadSummary(prev);
    const sum = S.summaries.get(prev) || {};
    take(sum.status === 'error' ? null : E.spentRows({ expenses: doc().list, ...(sum.data || {}) }).filter((r) => String(r.date).slice(0, 7) === prev), prev);
  } });
});

/* Les dépenses d'UNE journée commerciale, pour le Rapport journalier d'un supermarché
   (assets/day-report-spend.js) : les mêmes lignes que cette page, relues au serveur. */
window.addEventListener('kiwi:expense-day', async (e) => {
  const d = e.detail;
  if (!d || !d.day || (window.__kiwiRole || 'owner') !== 'owner') return;
  const month = d.day.slice(0, 7), slug = merchant();
  getStore();
  await loadSummary(month, true);
  if (slug !== merchant()) return;
  const sum = summaryOf(month);
  if (sum.status !== 'ok' || !sum.data) return;
  d.take(E.spentRows({ expenses: doc().list, ...sum.data }).filter((r) => r.date === d.day).map(lineOf), slug);
});

/* « Garder les catégories devinées » : chaque retrait que le motif a classé
   devient la même ligne que la fiche « Compléter » écrirait (identifiant tiré
   du mouvement, engine.js › completionId), en une seule écriture du document.
   « Divers » n'est pas une réponse : il reste à compléter. */
function acceptGuesses() {
  const raw = ((S.view && S.view.rows) || []).filter((r) => r.source === 'till' && r.guessed && r.category !== 'other');
  if (!raw.length) return;
  const d = doc();
  const now = Date.now();
  raw.forEach((r) => {
    const id = E.completionId(r.cashEventId);
    const prev = d.list.find((x) => x.id === id);
    const row = {
      id, date: r.date, amountCents: r.amountCents, category: r.category, method: 'cash', supplier: '',
      note: r.note || '', vatCents: 0, source: 'till', cashEventId: r.cashEventId,
      createdAt: prev && prev.createdAt ? prev.createdAt : now, updatedAt: E.nextStamp(prev && prev.updatedAt, now),
    };
    const i = d.list.findIndex((x) => x.id === id);
    if (i >= 0) d.list[i] = row; else d.list.push(row);
  });
  getStore().set(d);
  schedule();
  try { window.Kiwi.toast(raw.length === 1 ? tr('accepted1') : tr('acceptedN', { n: raw.length }), { type: 'success' }); } catch (_) {}
}

function exportCsv() {
  const rows = (S.view && S.view.rows) || [];
  const blob = new Blob(['﻿' + E.toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `depenses-${merchant() || 'kiwi'}-${S.range ? S.range.from + '_' + S.range.to : S.month}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function scanFile(file) {
  let photo = '';
  try { photo = await shrinkPhoto(file); } catch (_) { photo = ''; }
  const sheet = openSheet({ shopType: shopType(), mode: 'add', today: businessToday(), suppliers: suppliers(), photo, reading: true }, callbacks);
  if (!photo) { sheet.scanFailed('read'); return; }
  try {
    const r = await fetch('/api/ai/expense-ocr', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: merchant(), image: photo }),
    });
    const j = await r.json().catch(() => null);
    if (r.ok && j && j.ok && j.data) sheet.applyScan(j.data);
    else sheet.scanFailed(r.status === 429 ? 'quota' : 'read');
  } catch (_) {
    sheet.scanFailed('read');
  }
}

function bind(host) {
  host.addEventListener('click', (e) => {
    const a = e.target.closest('[data-xp-act]');
    if (a) {
      const act = a.dataset.xpAct;
      if (act === 'prev' || act === 'next') {
        S.month = shiftMonth(S.month, act === 'prev' ? -1 : 1);
        S.filter.day = '';
        loadSummary(S.month);
        render({ enter: true });
      } else if (act === 'add') {
        openSheet({ shopType: shopType(), mode: 'add', today: businessToday(), suppliers: suppliers() }, callbacks);
      } else if (act === 'scan') {
        const f = host.querySelector('[data-xp-file]');
        if (f) f.click();
      } else if (act === 'csv') {
        exportCsv();
      } else if (act === 'accept-guesses') {
        acceptGuesses();
      } else if (act === 'complete-first') {
        const first = ((S.view && S.view.rows) || []).find((r) => r.source === 'till' && r.guessed);
        if (first) openRow(first.id);
      } else if (act === 'open') {
        openRow(a.dataset.id);
      }
      return;
    }
    const per = e.target.closest('[data-xp-period]');
    if (per) { setRange(R.pick(per.dataset.xpPeriod, businessToday(), S.month)); return; }
    const f = e.target.closest('[data-xp-filter]');
    if (f) { S.filter.cat = S.filter.cat === f.dataset.xpFilter ? '' : f.dataset.xpFilter; render(); return; }
    const d = e.target.closest('[data-xp-day]');
    if (d && !d.disabled) { S.filter.day = S.filter.day === d.dataset.xpDay ? '' : d.dataset.xpDay; render(); }
  });
  host.querySelectorAll('[data-xp-from],[data-xp-to]').forEach((i) => i.addEventListener('change', () => {
    const v = (k) => (host.querySelector(`[data-xp-${k}]`) || {}).value;
    if (i.value && S.range) setRange({ kind: 'dates', ...R.clean(v('from'), v('to'), businessToday()) });
  }));
  const search = host.querySelector('[data-xp-search]');
  if (search) {
    search.addEventListener('input', () => {
      S.filter.q = search.value;
      const body = host.querySelector('.xp-list-body');
      if (body && S.view) body.innerHTML = listHtml(S.view.rows, S.filter);
    });
  }
  const file = host.querySelector('[data-xp-file]');
  if (file) {
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (f) scanFile(f);
    });
  }
}

function show() {
  /* La règle du patron (dashboard.html › wrap) entourait le chargeur ; ce
     gestionnaire le remplace, il la porte donc lui-même : un appareil
     déverrouillé par un gérant ne rouvre pas la copie locale. */
  if ((window.__kiwiRole || 'owner') !== 'owner') {
    try { window.Kiwi.toast(tr('ownerOnly'), { type: 'info' }); } catch (_) {}
    return;
  }
  getStore();
  if (!S.month) S.month = businessToday().slice(0, 7);
  S.filter = { cat: '', day: '', q: '' };
  /* Un supermarché retrouve toujours le mois en cours en revenant ici. */
  S.range = null;
  if (shopType() === 'epicerie') S.month = businessToday().slice(0, 7);
  since = Date.now();
  /* ce qui est déjà connu est lu d'abord : la page ne se dessine pas deux fois de suite */
  if (sample) loadSummary(S.month, true);
  render({ enter: true });
  if (!sample) loadSummary(S.month);
}

/* « Ajouter aux dépenses » sur une facture lue par l'assistant (agent-voice.js) :
   la fiche s'ouvre préremplie, les champs lus marqués « à vérifier », la photo
   jointe. Rien ne s'écrit sans « Enregistrer ». Rend { doneLabel } une fois
   enregistrée, 'cancelled' si la fiche se ferme sans, { error } si la page
   n'est pas permise. La même pièce déjà enregistrée s'ouvre au lieu d'un doublon. */
function fromDocument(ent, extra) {
  if ((window.__kiwiRole || 'owner') !== 'owner') return { error: tr('ownerOnly') };
  try { if (window.KiwiConfig && window.KiwiConfig.off && window.KiwiConfig.off('expenses')) return { error: tr('docOff') }; } catch (_) {}
  getStore();
  ensureStyle();          // la fiche s'ouvre ici sans la page Dépenses, qui seule posait le style
  const today = businessToday();
  const p = E.docPrefill(ent, today);
  const dup = E.docDuplicate(doc().list, ent);
  if (dup) {
    try { window.Kiwi.toast(tr('docAlready'), { type: 'info' }); } catch (_) {}
    openSheet({ shopType: shopType(), mode: 'edit', row: dup, today, suppliers: suppliers(), receiptUrl: dup.receiptKey ? receiptUrl(dup.id) : '' }, callbacks);
    return { doneLabel: tr('docAdded') };
  }
  const photo = extra && /^data:image\/jpeg;base64,/.test(String(extra.photo || '')) ? extra.photo : '';
  return new Promise((resolve) => {
    let saved = false;
    const sheet = openSheet({
      shopType: shopType(), mode: 'add', today, suppliers: suppliers(), photo,
      row: { vatCents: p.vatCents, method: p.method, note: p.ref ? tr('docNote', { n: p.ref }) : '' },
    }, { ...callbacks, onSave(row, x) { saved = true; callbacks.onSave(row, x); resolve({ doneLabel: tr('docAdded') }); } });
    sheet.applyScan({ amount: p.amountCents / 100, supplier: p.supplier, date: p.date, category: p.category });
    const el = sheet.el;
    if (!el || !el.parentNode) return;
    const mo = new MutationObserver(() => {
      if (el.isConnected) return;
      mo.disconnect();
      if (!saved) resolve('cancelled');
    });
    mo.observe(el.parentNode, { childList: true });
  });
}

function register() {
  const K = window.Kiwi;
  if (!K || !K.handlers) return false;
  K.handlers['nav-expenses'] = show;
  K.handlers['expense-from-doc'] = fromDocument;
  return true;
}
if (!register()) document.addEventListener('DOMContentLoaded', register, { once: true });
window.addEventListener('kiwi:langchange', () => { if (onPage()) render(); });
