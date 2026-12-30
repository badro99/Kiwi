/* Kiwi · LA CATÉGORIE D'UNE SORTIE DE CAISSE · assets/till-categories.js
 * ---------------------------------------------------------------------------
 * Pasta Corner, 23 nov. 2026 : 84 sorties du mois, chacune avec un motif tapé
 * à la main (« Khadar », « Gezar », « Saad »), et le patron devait les classer
 * une à une dans Dépenses. La caisse demande donc la catégorie au moment où
 * l'argent sort du tiroir, avec la même grille que la fiche du tableau de bord
 * (assets/expenses/sheet.js) : mêmes dix-sept catégories, mêmes icônes Material.
 *
 * Partagé par la caisse restaurant (caisse-accounting/drawer.js, par import())
 * et la caisse maison (pos-maison/cash-moves.js). La catégorie part avec le
 * mouvement (`movementCategory`, functions/api/cash-sessions.js) ; le motif
 * reste du texte lisible : le détail tapé, sinon le nom de la catégorie.
 *
 * Le dépôt en banque n'est pas une dépense : c'est la dernière tuile, sans
 * catégorie, et son motif « Dépôt banque » est celui qu'engine.js met à part. */

/* Même ordre et mêmes clés qu'assets/expenses/engine.js › CATEGORIES
   (tools/till-categories-test.mjs le vérifie). */
export const CATEGORIES = ['meat', 'produce', 'grocery', 'drinks', 'hygiene', 'packaging', 'supplier', 'energy',
  'rent', 'repairs', 'transport', 'staff', 'marketing', 'social', 'equipment', 'taxes', 'other'];
export const BANK = 'bank';
/* Une boutique ne cuisine pas : ces tuiles ne lui sont pas proposées
   (opts.shop ; même liste qu'engine.js › FOOD_CATS). Les clés restent valables. */
export const FOOD_CATS = ['meat', 'produce', 'grocery', 'drinks'];
/* Un supermarché paie ses livreurs au tiroir toute la journée (opts.market) : la
   marchandise d'abord, dont les quatre tuiles qu'une boutique n'a pas ; ni publicité
   ni réseaux sociaux. Quinze tuiles et la banque : quatre rangées pleines. */
export const MARKET_CATS = ['supplier', 'produce', 'meat', 'grocery', 'drinks', 'packaging', 'hygiene', 'transport',
  'staff', 'energy', 'rent', 'repairs', 'equipment', 'taxes', 'other'];
export const tilesFor = (opts = {}) => (opts.market ? MARKET_CATS : CATEGORIES.filter((c) => !opts.shop || !FOOD_CATS.includes(c)));

export const ICON = {
  meat: 'kebab_dining', produce: 'eco', grocery: 'local_grocery_store', drinks: 'local_drink',
  hygiene: 'cleaning_services', packaging: 'inventory', supplier: 'local_shipping', energy: 'bolt',
  rent: 'storefront', repairs: 'handyman', transport: 'two_wheeler', staff: 'group',
  marketing: 'campaign', social: 'thumb_up', equipment: 'skillet', taxes: 'gavel', other: 'more_horiz', bank: 'account_balance',
};

/* [français, anglais, arabe]. Le français est aussi le motif enregistré quand
   rien n'est tapé : c'est ce que le Z et le tableau de bord relisent. */
const WORDS = {
  meat: ['Viande', 'Meat', 'لحوم'],
  produce: ['Fruits et légumes', 'Fruit and veg', 'خضر وفواكه'],
  grocery: ['Épicerie', 'Groceries', 'بقالة'],
  drinks: ['Boissons', 'Drinks', 'مشروبات'],
  hygiene: ['Hygiène et nettoyage', 'Cleaning', 'نظافة وتنظيف'],
  packaging: ['Emballages', 'Packaging', 'تغليف'],
  supplier: ['Fournisseurs', 'Suppliers', 'موردون'],
  energy: ['Énergie et gaz', 'Energy and gas', 'طاقة وغاز'],
  rent: ['Loyer', 'Rent', 'كراء'],
  repairs: ['Réparations', 'Repairs', 'إصلاحات'],
  transport: ['Transport et livraison', 'Transport and delivery', 'نقل وتوصيل'],
  staff: ['Personnel et avances', 'Staff and advances', 'الموظفون والتسبيقات'],
  marketing: ['Publicité', 'Advertising', 'إشهار'],
  social: ['Réseaux sociaux', 'Social media', 'مواقع التواصل'],
  equipment: ['Matériel', 'Equipment', 'معدات'],
  taxes: ['Taxes', 'Taxes', 'ضرائب'],
  other: ['Divers', 'Other', 'متفرقات'],
  bank: ['Dépôt banque', 'Bank deposit', 'إيداع بنكي'],
  pick: ['Pour quoi ?', 'What for?', 'لماذا؟'],
  detail: ['Détail', 'Details', 'التفاصيل'],
  detailPh: ['Ce qui a été payé (facultatif)', 'What was paid for (optional)', 'ما الذي دُفع (اختياري)'],
  detailNeed: ['Ce qui a été payé', 'What was paid for', 'ما الذي دُفع'],
  needCat: ['Choisissez une catégorie', 'Pick a category', 'اختر فئة'],
  needDetail: ['Précisez ce qui a été payé', 'Say what was paid for', 'اذكر ما الذي دُفع'],
  whoStaff: ['À qui ?', 'To whom?', 'لمن؟'],
  whoSupplier: ['Quel fournisseur ?', 'Which supplier?', 'أي مورد؟'],
  find: ['Chercher un nom', 'Search a name', 'ابحث عن اسم'],
  loading: ['Chargement de la liste…', 'Loading the list…', 'جارٍ تحميل القائمة…'],
  offline: ['Liste indisponible', 'List unavailable', 'القائمة غير متاحة'],
  noStaff: ['Équipe vide', 'Team is empty', 'الفريق فارغ'],
  noSupplier: ['Aucun fournisseur', 'No supplier yet', 'لا مورد بعد'],
  advance: ['Avance', 'Advance', 'تسبيق'],
  supplierWord: ['Fournisseur', 'Supplier', 'مورد'],
  staffNote: ['Déduite de sa paie du mois', 'Taken off their pay this month', 'تُخصم من أجرته هذا الشهر'],
  supplierNote: ['Ajouté à son relevé, à valider par le patron', 'Added to their statement, for the owner to confirm', 'تضاف إلى كشفه، يؤكدها المالك'],
  already: ['Déjà {a} ce mois', 'Already {a} this month', 'سبق {a} هذا الشهر'],
  withThis: ['{a} avec celle-ci', '{a} with this one', '{a} مع هذا'],
  notListed: ['Pas dans la liste', 'Not in the list', 'ليس في القائمة'],
  typeName: ['Écrire son nom', 'Type their name', 'اكتب اسمه'],
  nameStaff: ['Nom de la personne', 'Person’s name', 'اسم الشخص'],
  nameSupplier: ['Nom du fournisseur', 'Supplier’s name', 'اسم المورد'],
  needName: ['Écrivez le nom de la personne payée', 'Type the name of who was paid', 'اكتب اسم من تم الدفع له'],
  newStaff: ['Nouveau : le patron pourra l’ajouter à l’équipe', 'New: the owner can add them to the team', 'جديد: يمكن للمالك إضافته إلى الفريق'],
  newSupplier: ['Nouveau : le patron pourra l’ajouter aux fournisseurs', 'New: the owner can add them to suppliers', 'جديد: يمكن للمالك إضافته إلى الموردين'],
};

export function lang() {
  try {
    const L = globalThis.window && globalThis.window.KiwiCaisseLang;
    const l = L && typeof L.get === 'function' ? L.get() : '';
    return l === 'en' || l === 'ar' ? l : 'fr';
  } catch (_) { return 'fr'; }
}
export function tr(key, l = lang()) {
  const w = WORDS[key];
  if (!w) return '';
  return w[l === 'en' ? 1 : l === 'ar' ? 2 : 0] || w[0];
}
export const isCategory = (c) => CATEGORIES.includes(c);

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Ce que la caisse enregistre. Le détail tapé est le motif ; sans détail, le
   nom français de la catégorie. « Divers » sans détail ne dit rien : refusé,
   comme l'ancien « Autre » sans motif. */
export function reasonFor(pick, detail, payee, kind = PAYEE_KIND[pick]) {
  const d = String(detail == null ? '' : detail).trim().slice(0, 80);
  if (pick === BANK) return { ok: true, reason: d ? 'Dépôt banque · ' + d : 'Dépôt banque', category: '' };
  if (!isCategory(pick)) return { ok: false, error: 'needCat' };
  if (pick === 'other' && !d) return { ok: false, error: 'needDetail' };
  /* Un bénéficiaire nommé (Personnel, Fournisseurs) : le motif le dit en
     clair pour le Z, l'identifiant part à côté (counterpartyActorId,
     functions/api/_till-payee.js) pour la paie et le relevé. */
  const who = payee && kind === payee.kind && payee.id && payee.name ? payee : null;
  if (who) {
    const head = (who.kind === 'staff' ? 'Avance · ' : 'Fournisseur · ') + String(who.name).trim();
    return { ok: true, reason: (d ? head + ' · ' + d : head).slice(0, 80), category: pick,
      payee: { kind: who.kind, id: who.id, name: who.name }, counterpartyActorId: who.kind + ':' + who.id };
  }
  return { ok: true, reason: (d || WORDS[pick][0]).slice(0, 80), category: pick };
}

/* Quelle catégorie demande « à qui ? ». Même table que le serveur
   (functions/api/_till-payee.js › PAYEE_FOR_CATEGORY). */
export const PAYEE_KIND = { staff: 'staff', supplier: 'supplier' };
/* « Pas dans la liste » : l'identifiant réservé que le serveur reconnaît
   (functions/api/_till-payee.js › NEW_ID). */
export const NEW = '_new';

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = Array.from(parts[0])[0] || '';
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : Array.from(parts[0])[1] || '';
  return (first + last).toUpperCase();
}
const fmtMad = (cents) => (Math.round(Number(cents) || 0) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/\u202f/g, ' ') + ' MAD';

/* La liste de la caisse (/api/till-payees), gardée sur l'appareil par magasin
   pour qu'une coupure réseau ne vide pas la feuille. Noms et rôles seulement. */
const CACHE = 'kiwiTillPayees:';
const lists = new Map();
function merchantSlug(opts) {
  if (opts && opts.merchant) return String(opts.merchant);
  try { const s = globalThis.window && globalThis.window.KiwiCashSessions; return s && typeof s.status === 'function' ? String(s.status().merchant || '') : ''; } catch (_) { return ''; }
}
function cached(slug) {
  try { const v = JSON.parse(globalThis.localStorage.getItem(CACHE + slug) || 'null'); return v && Array.isArray(v.staff) ? v : null; } catch (_) { return null; }
}
export function loadPayees(slug, fetcher = globalThis.fetch) {
  if (!slug || typeof fetcher !== 'function') return Promise.resolve(null);
  if (lists.has(slug)) return lists.get(slug);
  const p = Promise.resolve().then(() => fetcher('/api/till-payees?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' }))
    .then((r) => (r && r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !Array.isArray(data.staff)) throw new Error('payees');
      const list = { staff: data.staff, suppliers: Array.isArray(data.suppliers) ? data.suppliers : [] };
      try { globalThis.localStorage.setItem(CACHE + slug, JSON.stringify(list)); } catch (_) {}
      return list;
    })
    .catch(() => { lists.delete(slug); return cached(slug); });
  lists.set(slug, p);
  /* Une liste vieille de deux minutes se relit : l'avance d'il y a un instant
     doit apparaître dans « déjà ce mois ». */
  setTimeout(() => { if (lists.get(slug) === p) lists.delete(slug); }, 120000);
  return p;
}
export function forgetPayees(slug) { lists.delete(slug); }

const CSS = `
.tc-k,.tc-grid,.tc-detail{flex:1 0 100%;min-width:0}
.tc-k{font-size:12px;font-weight:600;color:var(--ink-3,#555);margin:0}
.tc-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 6px}
.tc-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:76px;padding:10px 6px;
  border-radius:14px;border:1px solid var(--line,#e4e1da);background:var(--surface,#fbfaf7);color:var(--ink,#0a0f0d);
  font-family:inherit;font-size:12.5px;font-weight:600;line-height:1.2;text-align:center;cursor:pointer;transition:background 150ms,border-color 150ms}
.tc-tile svg,.tc-tile i{width:24px;height:24px;color:var(--forest,#0b6e4f);fill:currentColor}
.tc-tile:hover{background:var(--paper-mute,#f1efe9)}
.tc-tile[aria-pressed="true"]{border-color:var(--forest,#0b6e4f);background:color-mix(in srgb,var(--forest,#0b6e4f) 10%,var(--surface,#fbfaf7));box-shadow:inset 0 0 0 1px var(--forest,#0b6e4f)}
.tc-tile.tc-bank{grid-column:span 2;flex-direction:row;min-height:48px;color:var(--ink-3,#555);font-weight:500}
.tc-detail{display:flex;flex-direction:column;gap:6px;margin:0}
.tc-payee{flex:1 0 100%;min-width:0;display:flex;flex-direction:column;gap:10px;margin:0 0 6px;padding:14px;border-radius:16px;
  border:1px solid color-mix(in srgb,var(--forest,#0b6e4f) 28%,var(--line,#e4e1da));background:color-mix(in srgb,var(--forest,#0b6e4f) 4%,var(--surface,#fbfaf7))}
.tc-payee.tc-new{animation:tc-rise 310ms cubic-bezier(0.34,1.45,0.5,1)}
@keyframes tc-rise{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.tc-payee-head{display:flex;align-items:center;justify-content:space-between;gap:10px;height:36px}
.tc-payee-head b{font-size:13px;font-weight:650;color:var(--ink,#0a0f0d)}
.tc-find{flex:0 1 210px;min-width:0;height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--line,#e4e1da);background:var(--surface,#fbfaf7);font:inherit;font-size:13px;color:var(--ink,#0a0f0d)}
.tc-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:8px;max-height:216px;overflow:auto;padding:2px}
.tc-person{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 10px;border-radius:14px;border:1px solid var(--line,#e4e1da);background:var(--surface,#fbfaf7);
  font-family:inherit;text-align:start;cursor:pointer;color:var(--ink,#0a0f0d);transition:border-color 150ms,background 150ms,transform 150ms}
.tc-person:hover{background:var(--paper-mute,#f1efe9)}
.tc-person:active{transform:scale(.98)}
.tc-person[aria-pressed="true"]{border-color:var(--forest,#0b6e4f);box-shadow:inset 0 0 0 1px var(--forest,#0b6e4f);background:color-mix(in srgb,var(--forest,#0b6e4f) 9%,var(--surface,#fbfaf7))}
.tc-av{flex:0 0 36px;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;letter-spacing:.02em;
  color:var(--riad-ink, var(--riad,#053b2c));background:color-mix(in srgb,var(--forest,#0b6e4f) 14%,var(--surface,#fbfaf7))}
.tc-av i,.tc-av svg{width:20px;height:20px;fill:currentColor}
.tc-person[aria-pressed="true"] .tc-av{color:var(--on-atlas, #f7f5f0);background:var(--forest,#0b6e4f)}
.tc-pn{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.tc-pn b{font-size:13px;font-weight:650;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.tc-pn small{font-size:12px;color:var(--ink-3,#555);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-pn small.tc-took{color:var(--forest,#0b6e4f);font-weight:600}
.tc-sum{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;background:var(--surface,#fbfaf7);border:1px solid color-mix(in srgb,var(--forest,#0b6e4f) 35%,var(--line,#e4e1da))}
.tc-sum i,.tc-sum svg{flex:0 0 20px;width:20px;height:20px;color:var(--forest,#0b6e4f);fill:currentColor}
.tc-sum div{display:flex;flex-direction:column;gap:2px;font-size:13px;line-height:1.35}
.tc-sum b{font-weight:650}
.tc-sum span{color:var(--ink-3,#555);font-size:12px}
.tc-msg{font-size:12px;color:var(--ink-3,#555);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.tc-person.tc-other{border-style:dashed}
.tc-person.tc-other .tc-av{background:transparent;border:1px dashed color-mix(in srgb,var(--forest,#0b6e4f) 45%,var(--line,#e4e1da));color:var(--forest,#0b6e4f)}
.tc-newname{flex:none;width:100%;max-width:none;height:44px;border-radius:12px;font-size:15px}
.tc-skel{height:56px;border-radius:14px;background:linear-gradient(90deg,var(--paper-mute,#f1efe9),var(--surface,#fbfaf7),var(--paper-mute,#f1efe9));background-size:200% 100%;animation:tc-shim 1.2s linear infinite}
@keyframes tc-shim{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.tc-payee.tc-new,.tc-skel{animation:none}}
.tc-detail label{font-size:12px;font-weight:600;color:var(--ink-3,#555)}
@media (max-width:420px){.tc-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.tc-tile.tc-bank{grid-column:span 3}}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById('tc-style')) return;
  const s = doc.createElement('style');
  s.id = 'tc-style';
  s.append(doc.createTextNode(CSS));
  (doc.head || doc.documentElement).appendChild(s);
}

/* La grille et le champ « Détail », peints dans `host` (le conteneur des motifs
   de la feuille). Rend { read(), repaint, pick } : read() donne { ok, reason,
   category } ou { ok:false, error, message }, plus { payee,
   counterpartyActorId } quand quelqu'un est nommé : la sortie envoie
   counterpartyActorId à côté de movementCategory. Le choix est en mémoire ici,
   pas dans le DOM : un repeint de la langue ne le perd pas.
   opts.amountInput : le champ du montant, pour dire « 700 MAD avec celle-ci ». */
export function mountPicker(host, opts = {}) {
  if (!host) return null;
  const doc = host.ownerDocument;
  ensureStyle(doc);
  let pick = '';
  let payee = null;           // { kind, id, name, monthCents }
  let query = '';
  let list = null;            // { staff, suppliers } | null
  let state = 'idle';         // idle | loading | ready | offline
  let slow = false;           // the placeholder waits 200 ms: a quick answer never shifts the sheet twice
  const slug = merchantSlug(opts);
  /* Au supermarché, chaque marchandise nomme son fournisseur (opts.goods, till-paid.js › GOODS). */
  const kindOf = (k) => PAYEE_KIND[k] || ((opts.goods || []).includes(k) ? 'supplier' : undefined);
  const inputId = (opts.idPrefix || 'tc') + '-detail';
  const amountInput = opts.amountInput || null;
  const amountCents = () => {
    const v = amountInput ? parseFloat(String(amountInput.value || '').replace(',', '.')) : NaN;
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
  };

  const people = () => {
    const kind = kindOf(pick);
    if (!kind || !list) return [];
    const all = kind === 'staff' ? list.staff : list.suppliers;
    const q = query.trim().toLocaleLowerCase('fr');
    return q ? all.filter((x) => String(x.name).toLocaleLowerCase('fr').includes(q)) : all;
  };
  const summary = (l) => {
    if (!payee) return '';
    const staff = payee.kind === 'staff';
    const head = staff ? tr('advance', l) + ' · ' + payee.name : tr('supplierWord', l) + ' · ' + payee.name;
    if (payee.id === NEW) {
      if (!String(payee.name || '').trim()) return '';
      return `<div class="tc-sum" data-till-payee-sum data-nolang><i data-icon="${staff ? 'person_add' : 'local_shipping'}" aria-hidden="true"></i>`
        + `<div><b>${esc(head)}</b><span>${esc((!staff && opts.supplierNew && opts.supplierNew(l)) || tr(staff ? 'newStaff' : 'newSupplier', l))}</span></div></div>`;
    }
    const bits = [(staff && opts.staffNote && opts.staffNote(l)) || tr(staff ? 'staffNote' : 'supplierNote', l)];
    if (staff && payee.monthCents > 0) {
      bits.push(tr('already', l).replace('{a}', fmtMad(payee.monthCents)));
      if (amountCents()) bits.push(tr('withThis', l).replace('{a}', fmtMad(payee.monthCents + amountCents())));
    }
    return `<div class="tc-sum" data-till-payee-sum data-nolang><i data-icon="${staff ? 'payments' : 'local_shipping'}" aria-hidden="true"></i>`
      + `<div><b>${esc(head)}</b><span>${esc(bits.join(' · '))}</span></div></div>`;
  };
  const panel = (l) => {
    const kind = kindOf(pick);
    if (!kind) return '';
    const title = tr(kind === 'staff' ? 'whoStaff' : 'whoSupplier', l);
    const all = list ? (kind === 'staff' ? list.staff : list.suppliers) : [];
    const isNew = !!payee && payee.kind === kind && payee.id === NEW;
    /* « Pas dans la liste » : toujours là, même hors ligne ; le nom tapé part
       dans le motif et le patron se voit proposer de l'ajouter. */
    const other = `<button type="button" class="tc-person tc-other" data-till-payee-new aria-pressed="${isNew}" data-nolang>`
      + `<span class="tc-av" aria-hidden="true"><i data-icon="person_add" aria-hidden="true"></i></span>`
      + `<span class="tc-pn"><b>${esc(tr('notListed', l))}</b><small>${esc(tr('typeName', l))}</small></span></button>`;
    const nameField = isNew
      ? `<input class="tc-find tc-newname" type="text" maxlength="60" data-till-payee-name autocomplete="off" enterkeyhint="done" placeholder="${esc(tr(kind === 'staff' ? 'nameStaff' : 'nameSupplier', l))}" aria-label="${esc(tr(kind === 'staff' ? 'nameStaff' : 'nameSupplier', l))}" value="${esc(payee.name || '')}" data-nolang>`
      : '';
    /* Avant la réponse, hors ligne ou liste vide : le même panneau (« Pas dans
       la liste » seul, le mot d'état dans l'en-tête), pour qu'une réponse
       rapide ne déplace pas le bouton « Enregistrer » sous le doigt. */
    let body = '';
    let note = '';
    if (state === 'loading' && !list && slow) body = `<div class="tc-people" aria-busy="true" aria-label="${esc(tr('loading', l))}">${'<div class="tc-skel"></div>'.repeat(4)}</div>`;
    else if (!list || !all.length) {
      if (state !== 'loading') note = tr(!list ? 'offline' : kind === 'staff' ? 'noStaff' : 'noSupplier', l);
      body = `<div class="tc-people" role="group" aria-label="${esc(title)}">${other}</div>${nameField}`;
    } else {
      const chip = (x) => {
        const on = !!payee && payee.kind === kind && payee.id === x.id;
        const sub = kind === 'staff'
          ? (x.monthCents > 0 ? `<small class="tc-took">${esc(tr('already', l).replace('{a}', fmtMad(x.monthCents)))}</small>` : (x.role ? `<small>${esc(x.role)}</small>` : ''))
          : '';
        const av = kind === 'staff' ? esc(initials(x.name)) : '<i data-icon="local_shipping" aria-hidden="true"></i>';
        return `<button type="button" class="tc-person" data-till-payee="${esc(x.id)}" aria-pressed="${on}" data-nolang>`
          + `<span class="tc-av" aria-hidden="true">${av}</span><span class="tc-pn"><b>${esc(x.name)}</b>${sub}</span></button>`;
      };
      const shown = people();
      body = `<div class="tc-people" role="group" aria-label="${esc(title)}">${shown.map(chip).join('')}${other}</div>${nameField}`;
    }
    const find = list && all.length > 8
      ? `<input class="tc-find" type="search" data-till-payee-find placeholder="${esc(tr('find', l))}" aria-label="${esc(tr('find', l))}" autocomplete="off" value="${esc(query)}" data-nolang>`
      : '';
    const msg = note ? `<span class="tc-msg" data-nolang>${esc(note)}</span>` : '';
    return `<div class="tc-payee" data-till-payee-panel="${kind}"><div class="tc-payee-head"><b data-nolang>${esc(title)}</b>${find}${msg}</div>${body}${summary(l)}</div>`;
  };
  const icons = () => {
    try { const w = globalThis.window; if (w && w.lucide && w.lucide.createIcons) w.lucide.createIcons(); } catch (_) {}
  };
  const paintPanel = () => {
    const l = lang();
    const old = host.querySelector('[data-till-payee-panel]');
    const html = panel(l);
    if (typeof opts.onPayee === 'function') opts.onPayee(payee, pick);
    const focusSel = doc.activeElement && doc.activeElement.matches && ['[data-till-payee-find]', '[data-till-payee-name]'].find((q) => doc.activeElement.matches(q));
    const hadFocus = !!focusSel;
    const caret = hadFocus ? doc.activeElement.selectionStart : null;
    if (old && !html) old.remove();
    else if (html) {
      const tmp = doc.createElement('div');
      tmp.innerHTML = html;
      const next = tmp.firstElementChild;
      /* Only a panel that was not there before rises in; a repaint (a tap, a
         letter in the search) swaps it in place without replaying that. */
      if (old) old.replaceWith(next);
      else {
        next.classList.add('tc-new');
        host.querySelector('.tc-grid').insertAdjacentElement('afterend', next);
        /* The names sit under the grid, below the fold of the sheet: bring
           them into view, or the cashier never sees « À qui ? » (1 Dec 2026). */
        try {
          const still = globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (typeof next.scrollIntoView === 'function') next.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
        } catch (_) {}
      }
      if (hadFocus) { const f = next.querySelector(focusSel); if (f) { f.focus(); try { f.setSelectionRange(caret, caret); } catch (_) {} } }
    }
    icons();
  };
  const ensureList = () => {
    if (!kindOf(pick) || list || state === 'loading') return;
    if (!slug) { state = 'offline'; return; }
    list = cached(slug);
    state = 'loading';
    slow = false;
    setTimeout(() => { if (state === 'loading' && !list) { slow = true; paintPanel(); } }, 200);
    (opts.load || loadPayees)(slug).then((got) => {
      if (got) list = got;
      state = list ? 'ready' : 'offline';
      if (payee && list) {
        const fresh = (payee.kind === 'staff' ? list.staff : list.suppliers).find((x) => x.id === payee.id);
        if (fresh) payee = { ...payee, monthCents: Number(fresh.monthCents) || 0 };
      }
      if (host.isConnected !== false) paintPanel();
    });
  };

  const paint = () => {
    const keep = host.querySelector('#' + inputId);
    const detail = keep ? keep.value : '';
    const l = lang();
    const tile = (k) => `<button type="button" class="tc-tile${k === BANK && !opts.market ? ' tc-bank' : ''}" data-till-cat="${k}" aria-pressed="${pick === k}" data-nolang>`
      + `<i data-icon="${k !== 'equipment' ? ICON[k] : opts.market ? 'scale' : opts.shop ? 'chair' : ICON[k]}" aria-hidden="true"></i><span>${esc(tr(k, l))}</span></button>`;
    host.innerHTML = `<div class="tc-k" data-nolang>${esc(tr('pick', l))}</div>
      <div class="tc-grid" role="group" aria-label="${esc(tr('pick', l))}">${[...tilesFor(opts), BANK].map(tile).join('')}</div>
      <div class="tc-detail"><label for="${inputId}" data-nolang>${esc(tr(pick === 'other' ? 'detailNeed' : 'detail', l))}</label>
        <input class="cm-custom-input" id="${inputId}" type="text" maxlength="80" autocomplete="off" enterkeyhint="done"
          placeholder="${esc(tr(pick === 'other' ? 'detailNeed' : 'detailPh', l))}" data-nolang></div>`;
    const input = host.querySelector('#' + inputId);
    if (input) input.value = detail;
    paintPanel();
  };
  host.onclick = (e) => {
    const fresh = e.target.closest && e.target.closest('[data-till-payee-new]');
    if (fresh && host.contains(fresh) && kindOf(pick)) {
      const kind = kindOf(pick);
      payee = payee && payee.kind === kind && payee.id === NEW ? null : { kind, id: NEW, name: '', monthCents: 0 };
      paintPanel();
      const f = host.querySelector('[data-till-payee-name]');
      if (f) f.focus();
      return;
    }
    const who = e.target.closest && e.target.closest('[data-till-payee]');
    if (who && host.contains(who)) {
      const kind = kindOf(pick);
      const x = list && kind && (kind === 'staff' ? list.staff : list.suppliers).find((p) => p.id === who.dataset.tillPayee);
      if (!x) return;
      payee = payee && payee.id === x.id && payee.kind === kind ? null : { kind, id: x.id, name: x.name, monthCents: Number(x.monthCents) || 0, ...(x.termsDays ? { termsDays: x.termsDays } : {}) };
      paintPanel();
      return;
    }
    const b = e.target.closest && e.target.closest('[data-till-cat]');
    if (!b || !host.contains(b)) return;
    const was = pick;
    pick = b.dataset.tillCat;
    if (was !== pick) { payee = null; query = ''; }
    host.querySelectorAll('[data-till-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const l = lang();
    const lab = host.querySelector('.tc-detail label');
    const input = host.querySelector('#' + inputId);
    if (lab) lab.textContent = tr(pick === 'other' ? 'detailNeed' : 'detail', l);
    if (input) {
      input.placeholder = tr(pick === 'other' ? 'detailNeed' : 'detailPh', l);
      if (pick === 'other') input.focus();
    }
    ensureList();
    paintPanel();
  };
  host.oninput = (e) => {
    if (e.target.matches && e.target.matches('[data-till-payee-name]') && payee && payee.id === NEW) {
      payee = { ...payee, name: e.target.value.replace(/\s+/g, ' ').replace(/·/g, '-').slice(0, 60) };
      const box = host.querySelector('[data-till-payee-panel]');
      const old = box && box.querySelector('[data-till-payee-sum]');
      const tmp = doc.createElement('div');
      tmp.innerHTML = summary(lang());
      const next = tmp.firstElementChild;
      if (old && next) old.replaceWith(next); else if (old) old.remove(); else if (next && box) box.appendChild(next);
      icons();
      return;
    }
    if (!e.target.matches || !e.target.matches('[data-till-payee-find]')) return;
    query = e.target.value;
    paintPanel();
  };
  if (amountInput) amountInput.addEventListener('input', () => { if (payee && payee.kind === 'staff' && payee.monthCents > 0) paintPanel(); });
  if (opts.preset && isCategory(opts.preset.pick)) { pick = opts.preset.pick; payee = opts.preset.payee || null; ensureList(); }
  paint();
  return {
    refresh: paintPanel,
    drop() { pick = ''; payee = null; paint(); },
    read() {
      const input = host.querySelector('#' + inputId);
      if (payee && payee.id === NEW && kindOf(pick) === payee.kind && !String(payee.name || '').trim()) {
        const f = host.querySelector('[data-till-payee-name]');
        if (f) f.focus();
        return { ok: false, error: 'needName', message: tr('needName') };
      }
      const r = reasonFor(pick, input ? input.value : '', payee && payee.id === NEW ? { ...payee, name: String(payee.name).trim() } : payee, kindOf(pick));
      if (!r.ok) {
        r.message = tr(r.error);
        if (r.error === 'needDetail' && input) input.focus();
      }
      if (r.ok && r.payee && slug) forgetPayees(slug);
      return r;
    },
    repaint: paint,
    get pick() { return pick; },
    get payee() { return payee; },
  };
}
