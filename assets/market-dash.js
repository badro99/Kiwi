/* Supermarché · l'inventaire du tableau de bord.
 *
 * Les gestes d'un petit supermarché, en tête de page : Réception, Comptage,
 * Nouvel article. Une ligne montre son stock et ne parle ni de couleur ni de
 * taille ; le stock se change dans la fiche de l'article, jamais d'un appui sur
 * la liste (propriétaire, 30 décembre 2026), pour que chaque mouvement soit voulu. L'écran de scan est celui de la caisse (assets/market-stock.js).
 * Chargé par pages-pro-boutique.js pour le métier « epicerie » seulement. */
import { openStockScan, pendingStock, heldOf } from './market-stock.js?v=42';
import { outWords } from './market-out.js?v=1';
import { groceryPhoto, perWord } from './market-form.js?v=123';
import { shelfLine, placeHtml, wirePlace, readPlace, tops, kids, countOf, usualSubs, ensureSub, shelfWords, shelfPath, subPills, topId } from './market-shelf.js?v=17';
export * from './market-shelf.js?v=17';
import { camSupported, camScanner } from './retail-cam-scan.js?v=2';

const W = {
  fr: { in: 'Réception', count: 'Comptage', add: 'Nouvel article', import: 'Importer un fichier', item: 'Article', price: 'Prix', stock: 'En stock', low: 'Stock bas', out: 'Épuisé', none: 'Sans rayon', arch: 'Archivé', coded: (n) => `${n} avec code-barres`,
    empty: 'Votre inventaire est vide', emptyText: 'Touchez Réception et scannez vos articles un par un. Kiwi propose le nom, vous mettez le prix. Vous avez déjà une liste ? Importez le fichier.' },
  en: { in: 'Delivery', count: 'Count', add: 'New item', import: 'Import a file', item: 'Item', price: 'Price', stock: 'In stock', low: 'Low stock', out: 'Out of stock', none: 'No aisle', arch: 'Archived', coded: (n) => `${n} with a barcode`,
    empty: 'Your inventory is empty', emptyText: 'Tap Delivery and scan your items one by one. Kiwi suggests the name, you set the price. Already have a list? Import the file.' },
  ar: { in: 'استلام', count: 'جرد', add: 'سلعة جديدة', import: 'استيراد ملف', item: 'السلعة', price: 'الثمن', stock: 'في المخزون', low: 'مخزون منخفض', out: 'نفد', none: 'بدون رف', arch: 'مؤرشف', coded: (n) => `${n} برمز`,
    empty: 'مخزونك فارغ', emptyText: 'اضغط استلام وامسح السلع واحدة بواحدة. Kiwi يقترح الاسم وأنت تضع الثمن. لديك لائحة؟ استورد الملف.' },
};
const w = (lang) => W[lang] || W.fr;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SCAN = '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M40-120v-200h80v120h120v80H40Zm680 0v-80h120v-120h80v200H720ZM160-240v-480h80v480h-80Zm120 0v-480h40v480h-40Zm120 0v-480h80v480h-80Zm120 0v-480h120v480H520Zm160 0v-480h40v480h-40Zm80 0v-480h40v480h-40ZM40-640v-200h200v80H120v120H40Zm800 0v-120H720v-80h200v200h-80Z"/></svg>';
const OUT = '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-160v-487L216-423l-56-57 320-320 320 320-56 57-224-224v487h-80Z"/></svg>';
const COUNT = '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M222-200 80-342l56-56 85 85 170-170 56 57-225 226Zm0-320L80-662l56-56 85 85 170-170 56 57-225 226Zm298 240v-80h360v80H520Zm0-320v-80h360v80H520Z"/></svg>';

export function open(o) {
  css();
  const toast = (m) => window.Kiwi && window.Kiwi.toast && window.Kiwi.toast(m);
  openStockScan({ ...o, photo: groceryPhoto, mayCreate: true, mayCount: true,
    money: (n) => o.price(n) + ' ' + o.cur, bill: true,
    onPay: (supplier, amount) => window.Kiwi.handlers['sup-bill'](null, [supplier.id, Math.round(amount * 100), supplier.name].join('|')),
    camera: camSupported() ? camScanner({ prefix: 'mksc', toast, say: (s) => s }) : null });
}
/* Le clic « Réception » / « Comptage » : la page donne son contexte, l'action vit ici. */
export function serve(ctx) { if (window.Kiwi && window.Kiwi.handlers) { window.Kiwi.handlers['bqx-mk'] = (_el, arg) => open(ctx(arg)); shelfActions(() => ctx('in')); } }
const left = (merchant, m) => { const n = pendingStock(merchant, m); return n ? ` <span class="mkd-n">${n}</span>` : ''; };
/* Les boutons d'en-tête : le plein, toujours le dernier. */
export function actions(lang, merchant, plus, more) {
  const t = w(lang);
  return `<button class="kb" data-action="bqx-new">${plus}${esc(t.add)}</button>
    <button class="kb" data-action="bqx-mk" data-arg="count">${COUNT}${esc(t.count)}${left(merchant, 'count')}</button>
    <button class="kb" data-action="bqx-mk" data-arg="out">${OUT}${esc(outWords(lang).outAsk)}${left(merchant, 'out')}</button>
    ${more}<button class="kb atlas" data-action="bqx-mk" data-arg="in">${SCAN}${esc(t.in)}${left(merchant, 'in')}</button>`;
}
export function empty(lang) {
  const t = w(lang);
  return { head: t.empty, text: t.emptyText, acts: `<div class="bqx-empty-acts"><button class="kb" data-action="bqx-import">${esc(t.import)}</button><button class="kb" data-action="bqx-new">${esc(t.add)}</button><button class="kb atlas" data-action="bqx-mk" data-arg="in">${SCAN}${esc(t.in)}</button></div>` };
}
export const coded = (lang, cat) => w(lang).coded(cat.listProducts({}).filter((p) => cat.getProduct(p.id).variants.some((v) => (v.barcodes || []).length)).length);
export function head(lang) { const t = w(lang); css(); return `<div class="bqx-lhead mkd-r" aria-hidden="true"><span></span><span>${esc(t.item)}</span><span class="r">${esc(t.price)}</span><span class="r">${esc(t.stock)}</span></div>`; }
/* Le stock d'un article, à lire. */
export function stock(p, data) {
  const u = p.soldBy === 'kg' ? 'kg' : p.soldBy === 'l' ? 'L' : '';
  return `<span class="mkd-s"><b>${data.variants.reduce((s, v) => s + heldOf(v), 0)}</b><small>${u}</small></span>`;
}
export function note(p, data, low, lang) {
  const n = data.variants.reduce((s, v) => s + heldOf(v), 0), t = w(lang);
  return p.archived ? '' : n <= 0 ? ` · <span class="mkd-out">${esc(t.out)}</span>` : n <= low ? ` · <span class="mkd-low">${esc(t.low)}</span>` : '';
}
/* x : { attrs, lead, badge, style } venus de la page, pour la sélection et la photo. */
export function row(p, data, low, lang, x) {
  const t = w(lang);
  return `<div ${x.attrs} style="${x.style}"><span class="bqx-rlead">${x.lead}</span>
      <span class="bqx-rname"><b>${esc(p.name)}</b><small><span class="bqx-dot"></span>${esc(p.archived ? t.arch : shelfLine(window.KiwiBoutiqueCatalog, p, lang))}${note(p, data, low, lang)}</small></span>
      <span class="bqx-rnum bqx-rprice">${x.price}${perWord(p)}</span>${stock(p, data)}</div>`;
}

/* ───────────── rayons et sous-catégories ───────────── */
const P = {
  fr: { move: 'Ranger la sélection', moveSub: (n) => `${n} article${n > 1 ? 's' : ''}. Changez le rayon, le fournisseur, ou les deux.`, save: 'Enregistrer', cancel: 'Annuler', moved: 'Articles rangés', subs: 'Sous-catégories', addSub: 'Sous-catégorie', newSub: 'Nouvelle sous-catégorie', editSub: 'Modifier la sous-catégorie', name: 'Nom', under: 'Dans le rayon', usual: 'Souvent utilisées', needs: 'Écrivez un nom.', made: 'Sous-catégorie créée', saved: 'Sous-catégorie enregistrée', del: 'Supprimer', gone: 'Sous-catégorie supprimée', goneSub: (n, a) => (n ? `${n} article${n > 1 ? 's sont restés' : ' est resté'} dans ${a}.` : ''), count: (n) => `${n} sous-catégorie${n > 1 ? 's' : ''}`, delSub: (n, a) => (n ? `La supprimer n'efface aucun article : ${n} reste${n > 1 ? 'nt' : ''} dans ${a}.` : '') },
  en: { move: 'Sort the selection', moveSub: (n) => `${n} item${n === 1 ? '' : 's'}. Change the aisle, the supplier, or both.`, save: 'Save', cancel: 'Cancel', moved: 'Items sorted', subs: 'Subcategories', addSub: 'Subcategory', newSub: 'New subcategory', editSub: 'Edit subcategory', name: 'Name', under: 'In the aisle', usual: 'Often used', needs: 'Type a name.', made: 'Subcategory created', saved: 'Subcategory saved', del: 'Delete', gone: 'Subcategory deleted', goneSub: (n, a) => (n ? `${n} item${n === 1 ? '' : 's'} stayed in ${a}.` : ''), count: (n) => `${n} subcategor${n === 1 ? 'y' : 'ies'}`, delSub: (n, a) => (n ? `Deleting it removes no item: ${n} stay${n === 1 ? 's' : ''} in ${a}.` : '') },
  ar: { move: 'ترتيب المحدد', moveSub: (n) => `${n === 1 ? 'سلعة واحدة' : n === 2 ? 'سلعتان' : n + (n > 10 ? ' سلعة' : ' سلع')}. غيّر الرف أو المورد أو كليهما.`, save: 'حفظ', cancel: 'إلغاء', moved: 'تم ترتيب السلع', subs: 'الفئات الفرعية', addSub: 'فئة فرعية', newSub: 'فئة فرعية جديدة', editSub: 'تعديل الفئة الفرعية', name: 'الاسم', under: 'في الرف', usual: 'الأكثر استعمالا', needs: 'اكتب اسما.', made: 'تم إنشاء الفئة الفرعية', saved: 'تم حفظ الفئة الفرعية', del: 'حذف', gone: 'تم حذف الفئة الفرعية', goneSub: (n, a) => (n ? `بقيت ${n} سلعة في ${a}.` : ''), count: (n) => (n === 1 ? 'فئة فرعية واحدة' : n === 2 ? 'فئتان فرعيتان' : n + (n > 10 ? ' فئة فرعية' : ' فئات فرعية')), delSub: (n, a) => (n ? `الحذف لا يمسح أي سلعة: ${n} تبقى في ${a}.` : '') },
};
const p18 = (lang) => P[lang] || P.fr;
/* Plusieurs articles d'un coup : leur rayon, leur sous-catégorie, leur fournisseur. */
export function bulkPlace(o) {
  const t = p18(o.lang), f = { cat: o.cat, lang: o.lang, ui: 'pf', keep: true };
  const m = o.modal({ title: t.move, desc: esc(t.moveSub(o.ids.length)), width: 520, body: `<div class="bqx-pf msf-dlg" data-msf-bulk>${placeHtml(f)}</div>`,
    foot: `<button class="kb ghost" data-dismiss>${esc(t.cancel)}</button><button data-activation=write class="kb atlas" data-msf-bulk-ok>${esc(t.save)}</button>` });
  wirePlace(m.el, f);
  m.el.querySelector('[data-msf-bulk-ok]').addEventListener('click', () => {
    let set = null;
    o.cat.batch(() => { set = readPlace(m.el, f); if (Object.keys(set).length) o.ids.forEach((id) => o.cat.updateProduct(id, set)); });
    m.close(); o.done(Object.keys(set).length ? t.moved : '');
  });
  return m;
}
/* Sous la carte d'un rayon : ses sous-catégories, et de quoi en ajouter une. */
export const subsHtml = (cat, id, lang) => { css(); const t = p18(lang), add = '<svg width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
  return `<div class="mkd-subs" role="group" aria-label="${esc(t.subs)}">${kids(cat, id).map((k) => `<button type="button" class="mkd-sub" data-action="bqx-sub-edit" data-arg="${esc(k.id)}">${esc(k.name)} <span>${cat.categoryCount(k.id)}</span></button>`).join('')}<button type="button" data-activation=write class="mkd-sub is-add" data-action="bqx-sub-new" data-arg="${esc(id)}">${add}${esc(t.addSub)}</button></div>`; };
export const subsCount = (cat, lang) => { const n = tops(cat).reduce((s, c) => s + kids(cat, c.id).length, 0); return n ? p18(lang).count(n) : ''; };
function shelfActions(ctx) {
  const H = window.Kiwi.handlers, note = (m, d) => window.Kiwi.toast(m, { type: 'success', duration: 2200, ...(d ? { desc: d } : {}) });
  const sheet = (o, id) => {
    const cat = o.cat, t = p18(o.lang), cur = id && cat.listCategories().find((c) => c.id === id), up = cur ? cur.parentId : o.parent, more = cur ? [] : usualSubs(cat, up, o.lang), n = cur ? cat.categoryCount(id) : 0, upName = shelfPath(cat, up);
    const m = window.Kiwi.modal({ title: cur ? t.editSub : t.newSub, tag: cur ? undefined : upName, width: 480,
      body: `<form data-mkd-sub><div class="kf-group"><label class="kf-label" for="mkd-sn">${esc(t.name)}</label><input class="kf-input" id="mkd-sn" maxlength="40" autocomplete="off" value="${esc(cur ? cur.name : '')}"></div>
        ${more.length ? `<div class="kf-group"><span class="kf-label">${esc(t.usual)}</span><div class="mkd-subs is-in">${more.map((x) => `<button type="button" class="mkd-sub" data-mkd-use="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>` : ''}
        ${cur ? `<div class="kf-group"><label class="kf-label" for="mkd-su">${esc(t.under)}</label><select class="kf-input" id="mkd-su">${tops(cat).map((c) => `<option value="${esc(c.id)}"${c.id === up ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>${n ? `<p class="mkd-help">${esc(t.delSub(n, upName))}</p>` : ''}` : ''}</form>`,
      foot: `${cur ? `<button data-activation=write class="kb ghost danger-text" data-mkd-del>${esc(t.del)}</button>` : ''}<button class="kb ghost" data-dismiss>${esc(t.cancel)}</button><button data-activation=write class="kb atlas" data-mkd-ok>${esc(t.save)}</button>` });
    const q = (s) => m.el.querySelector(s), name = q('#mkd-sn');
    const save = () => {
      const v = name.value.replace(/\s+/g, ' ').trim(); if (!v) { name.setAttribute('aria-invalid', 'true'); name.focus(); window.Kiwi.toast(t.needs, { type: 'warn' }); return; }
      cat.batch(() => { if (!cur) ensureSub(cat, up, v); else { if (v !== cur.name) cat.renameCategory(id, v); if (q('#mkd-su').value !== up) cat.setCategoryParent(id, q('#mkd-su').value); } });
      m.close(); note(cur ? t.saved : t.made, cur ? '' : `${upName} › ${v}`);
    };
    q('[data-mkd-ok]').addEventListener('click', save);
    q('[data-mkd-sub]').addEventListener('submit', (e) => { e.preventDefault(); save(); });
    m.el.querySelectorAll('[data-mkd-use]').forEach((b) => b.addEventListener('click', () => { name.value = b.dataset.mkdUse; save(); }));
    const del = q('[data-mkd-del]'); if (del) del.addEventListener('click', () => { cat.deleteCategory(id, { reassignTo: up }); m.close(); note(t.gone, t.goneSub(n, upName)); });   // ses articles restent dans le rayon
    setTimeout(() => { if (!more.length || cur) name.focus(); }, 60);
  };
  H['bqx-sub-new'] = (_el, arg) => sheet({ ...ctx(), parent: arg });
  H['bqx-sub-edit'] = (_el, arg) => sheet(ctx(), arg);
}

function css() {
  if (document.getElementById('mkd-css')) return;
  const s = document.createElement('style'); s.id = 'mkd-css';
  s.textContent = `.bqcv-card:has(.mkd-subs){align-content:start}.bqcv-card .mkd-subs{grid-column:1/-1}.mkd-subs{display:flex;flex-wrap:wrap;gap:8px}.mkd-sub{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1px solid var(--n-200,#E2DED5);border-radius:18px;background:transparent;color:var(--ink,#0A0F0D);font:500 13.5px var(--sans,inherit);cursor:pointer}.mkd-sub:hover{border-color:var(--atlas,#0B6E4F)}.mkd-sub:focus-visible{outline:2px solid var(--atlas,#0B6E4F);outline-offset:2px}.mkd-sub span{color:var(--n-500,#77807b);font-variant-numeric:tabular-nums}.mkd-sub.is-add{border-style:dashed;color:var(--atlas,#0B6E4F)}
  .mkd-help{margin:0;font-size:13.5px;line-height:1.5;color:var(--n-600,#56605B)}.bqx-subcats{flex-basis:100%}[data-kbs-top]:not(:empty){margin:0 0 16px}
  .bqx-lhead.mkd-r,.bqx-row.mkd-r{grid-template-columns:40px minmax(0,1fr) 130px 120px}.bqx-lhead.mkd-r>:nth-child(3){display:block}
  .mkd-s{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;justify-self:end;font-variant-numeric:tabular-nums}.mkd-s small{width:18px;font-size:12.5px;color:var(--n-500,#77807b)}.mkd-s>b{font-weight:600}
  .mkd-out{color:var(--danger,#B4452E);font-weight:600}.mkd-low{color:var(--warn-ink,#8A5A0B);font-weight:600}html[data-theme="dark"] .mkd-out{color:#F08F78}html[data-theme="dark"] .mkd-low{color:#E6B84D}
  .mkd-n{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:color-mix(in srgb,currentColor 16%,transparent);font-size:12px;font-variant-numeric:tabular-nums}
  @media (max-width:640px){.bqx-row.mkd-r{grid-template-columns:40px minmax(0,1fr) auto}.bqx-row.mkd-r .bqx-rname{grid-row:1}.bqx-row.mkd-r .bqx-rlead{grid-row:1/3}.bqx-row.mkd-r .mkd-s{grid-column:2/-1;grid-row:2}}
  .mksc-cam { position: fixed; inset: 0; z-index: 8600; background: rgba(4, 12, 9, 0.92); display: flex; align-items: center; justify-content: center; padding: 20px; animation: mksc-cam-in 180ms ease; } @keyframes mksc-cam-in { from { opacity: 0; } to { opacity: 1; } } .mksc-cam-box { position: relative; width: min(560px, 100%); aspect-ratio: 3 / 4; max-height: 100%; border-radius: 20px; overflow: hidden; background: #000; box-shadow: 0 30px 80px -30px rgba(0, 0, 0, 0.9); } @media (min-width: 720px) { .mksc-cam-box { aspect-ratio: 4 / 3; width: min(760px, 100%); } } .mksc-cam-video { width: 100%; height: 100%; object-fit: cover; display: block; } .mksc-cam-frame { position: absolute; left: 12%; right: 12%; top: 28%; bottom: 28%; pointer-events: none; } .mksc-cam-frame i { position: absolute; width: 30px; height: 30px; border: 3px solid #7DF2B0; border-radius: 4px; } .mksc-cam-frame i:nth-child(1) { top: 0; left: 0; border-right: 0; border-bottom: 0; } .mksc-cam-frame i:nth-child(2) { top: 0; right: 0; border-left: 0; border-bottom: 0; } .mksc-cam-frame i:nth-child(3) { bottom: 0; left: 0; border-right: 0; border-top: 0; } .mksc-cam-frame i:nth-child(4) { bottom: 0; right: 0; border-left: 0; border-top: 0; } .mksc-cam-laser { position: absolute; left: 6px; right: 6px; height: 2.5px; background: #7DF2B0; border-radius: 999px; box-shadow: 0 0 14px 2px rgba(125, 242, 176, 0.6); animation: mksc-cam-sweep 1.9s ease-in-out infinite; } @keyframes mksc-cam-sweep { 0%, 100% { top: 4px; } 50% { top: calc(100% - 6px); } } .mksc-cam-bar { position: absolute; left: 0; right: 0; bottom: 0; padding: 18px 16px 16px; background: linear-gradient(to top, rgba(0, 0, 0, 0.78), transparent); display: flex; flex-direction: column; gap: 12px; align-items: center; } .mksc-cam-hint { color: rgba(255, 255, 255, 0.9); font-size: 13.5px; text-align: center; } .mksc-cam-acts { display: flex; gap: 10px; } .mksc-cam-btn { padding: 10px 18px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.3); background: rgba(255, 255, 255, 0.12); color: #F7F5F0; font-size: 13.5px; font-weight: 600; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); } .mksc-cam-btn.is-on { background: #7DF2B0; color: #0A0F0D; border-color: #7DF2B0; } .mksc-cam-btn.is-close { background: rgba(255, 255, 255, 0.92); color: #0A0F0D; border-color: transparent; }
  @media (prefers-reduced-motion:reduce){.mksc-cam,.mksc-cam-laser{animation:none}}`;
  document.head.appendChild(s);
}

/* Combien d'étiquettes de cet article ? 1 proposé, ou tout le stock ; le nombre se tape.
   La fenêtre est celle du tableau de bord (_bqxAskCopies, pages-pro-boutique.js). */
export function pickLabels(o) {
  const d = o.cat.getProduct(o.pid), label = d && d.variants.map((v) => o.label(o.pid, v)).find(Boolean);
  if (!label) { o.none(); return; }
  o.ask((copies) => o.print(label, copies), label.title, 1, o.n, 999);
}
