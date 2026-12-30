/* Supermarché · l'inventaire du tableau de bord.
 *
 * Les gestes d'un petit supermarché, en tête de page : Réception, Comptage,
 * Nouvel article. Chaque ligne porte son − N + et ne parle ni de couleur ni de
 * taille. L'écran de scan est celui de la caisse (assets/market-stock.js).
 * Chargé par pages-pro-boutique.js pour le métier « epicerie » seulement. */
import { openStockScan, pendingStock, stepHtml, wireSteps, flushSteps, heldOf } from './market-stock.js?v=2';
import { groceryPhoto, perWord } from './market-form.js?v=28';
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
const COUNT = '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M222-200 80-342l56-56 85 85 170-170 56 57-225 226Zm0-320L80-662l56-56 85 85 170-170 56 57-225 226Zm298 240v-80h360v80H520Zm0-320v-80h360v80H520Z"/></svg>';

export function open(o) {
  css(); flushSteps();
  const toast = (m) => window.Kiwi && window.Kiwi.toast && window.Kiwi.toast(m);
  openStockScan({ ...o, photo: groceryPhoto, mayCreate: true, mayCount: true,
    money: (n) => o.price(n) + ' ' + o.cur,
    camera: camSupported() ? camScanner({ prefix: 'mksc', toast, say: (s) => s }) : null });
}
/* Le clic « Réception » / « Comptage » : la page donne son contexte, l'action vit ici. */
export function serve(ctx) { if (window.Kiwi && window.Kiwi.handlers) window.Kiwi.handlers['bqx-mk'] = (_el, arg) => open(ctx(arg)); }
const left = (merchant, m) => { const n = pendingStock(merchant, m); return n ? ` <span class="mkd-n">${n}</span>` : ''; };
/* Les boutons d'en-tête : le plein, toujours le dernier. */
export function actions(lang, merchant, plus, more) {
  const t = w(lang);
  return `<button class="kb" data-action="bqx-new">${plus}${esc(t.add)}</button>
    <button class="kb" data-action="bqx-mk" data-arg="count">${COUNT}${esc(t.count)}${left(merchant, 'count')}</button>
    ${more}<button class="kb atlas" data-action="bqx-mk" data-arg="in">${SCAN}${esc(t.in)}${left(merchant, 'in')}</button>`;
}
export function empty(lang) {
  const t = w(lang);
  return { head: t.empty, text: t.emptyText, acts: `<div class="bqx-empty-acts"><button class="kb" data-action="bqx-import">${esc(t.import)}</button><button class="kb" data-action="bqx-new">${esc(t.add)}</button><button class="kb atlas" data-action="bqx-mk" data-arg="in">${SCAN}${esc(t.in)}</button></div>` };
}
export const coded = (lang, cat) => w(lang).coded(cat.listProducts({}).filter((p) => cat.getProduct(p.id).variants.some((v) => (v.barcodes || []).length)).length);
export function head(lang) { const t = w(lang); css(); return `<div class="bqx-lhead mkd-r" aria-hidden="true"><span></span><span>${esc(t.item)}</span><span class="r">${esc(t.price)}</span><span class="r">${esc(t.stock)}</span></div>`; }
/* Le stock d'un article : − N +, ou le chiffre quand il a plusieurs déclinaisons. */
export function stock(p, data, lang, off) {
  const one = data.variants.length === 1 ? data.variants[0] : null, u = p.soldBy === 'kg' ? 'kg' : p.soldBy === 'l' ? 'L' : '';
  return `<span class="mkd-s">${one && !off && !p.archived ? stepHtml(one, p.name, lang) : `<b>${data.variants.reduce((s, v) => s + heldOf(v), 0)}</b>`}<small>${u}</small></span>`;
}
export function note(p, data, low, lang) {
  const n = data.variants.reduce((s, v) => s + heldOf(v), 0), t = w(lang);
  return p.archived ? '' : n <= 0 ? ` · <span class="mkd-out">${esc(t.out)}</span>` : n <= low ? ` · <span class="mkd-low">${esc(t.low)}</span>` : '';
}
/* x : { attrs, lead, badge, style } venus de la page, pour la sélection et la photo. */
export function row(p, data, low, lang, x) {
  const t = w(lang);
  return `<div ${x.attrs} style="${x.style}"><span class="bqx-rlead">${x.lead}</span>
      <span class="bqx-rname"><b>${esc(p.name)}</b><small><span class="bqx-dot"></span>${esc(p.archived ? t.arch : data.category ? data.category.name : t.none)}${note(p, data, low, lang)}</small></span>
      <span class="bqx-rnum bqx-rprice">${x.price}${perWord(p)}</span>${stock(p, data, lang, x.off)}</div>`;
}
export function wire(grid, cat) { css(); wireSteps(grid, { cat }); }

function css() {
  if (document.getElementById('mkd-css')) return;
  const s = document.createElement('style'); s.id = 'mkd-css';
  s.textContent = `.bqx-lhead.mkd-r,.bqx-row.mkd-r{grid-template-columns:40px minmax(0,1fr) 130px 196px}.bqx-lhead.mkd-r>:nth-child(3){display:block}
  .mkd-s{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;justify-self:end;font-variant-numeric:tabular-nums}.mkd-s small{width:18px;font-size:12.5px;color:var(--n-500,#77807b)}.mkd-s>b{font-weight:600}
  .bqx-inv .mks-step{padding:2px}.bqx-inv .mks-step button{width:40px;height:38px}.bqx-inv .mks-step input{height:38px;width:50px;font-size:16px}
  .mkd-out{color:var(--danger,#B4452E);font-weight:600}.mkd-low{color:var(--warn-ink,#8A5A0B);font-weight:600}html[data-theme="dark"] .mkd-out{color:#F08F78}html[data-theme="dark"] .mkd-low{color:#E6B84D}
  .mkd-n{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:color-mix(in srgb,currentColor 16%,transparent);font-size:12px;font-variant-numeric:tabular-nums}
  @media (max-width:640px){.bqx-row.mkd-r{grid-template-columns:40px minmax(0,1fr) auto}.bqx-row.mkd-r .bqx-rname{grid-row:1}.bqx-row.mkd-r .bqx-rlead{grid-row:1/3}.bqx-row.mkd-r .mkd-s{grid-column:2/-1;grid-row:2}}
  .mksc-cam { position: fixed; inset: 0; z-index: 8600; background: rgba(4, 12, 9, 0.92); display: flex; align-items: center; justify-content: center; padding: 20px; animation: mksc-cam-in 180ms ease; } @keyframes mksc-cam-in { from { opacity: 0; } to { opacity: 1; } } .mksc-cam-box { position: relative; width: min(560px, 100%); aspect-ratio: 3 / 4; max-height: 100%; border-radius: 20px; overflow: hidden; background: #000; box-shadow: 0 30px 80px -30px rgba(0, 0, 0, 0.9); } @media (min-width: 720px) { .mksc-cam-box { aspect-ratio: 4 / 3; width: min(760px, 100%); } } .mksc-cam-video { width: 100%; height: 100%; object-fit: cover; display: block; } .mksc-cam-frame { position: absolute; left: 12%; right: 12%; top: 28%; bottom: 28%; pointer-events: none; } .mksc-cam-frame i { position: absolute; width: 30px; height: 30px; border: 3px solid #7DF2B0; border-radius: 4px; } .mksc-cam-frame i:nth-child(1) { top: 0; left: 0; border-right: 0; border-bottom: 0; } .mksc-cam-frame i:nth-child(2) { top: 0; right: 0; border-left: 0; border-bottom: 0; } .mksc-cam-frame i:nth-child(3) { bottom: 0; left: 0; border-right: 0; border-top: 0; } .mksc-cam-frame i:nth-child(4) { bottom: 0; right: 0; border-left: 0; border-top: 0; } .mksc-cam-laser { position: absolute; left: 6px; right: 6px; height: 2.5px; background: #7DF2B0; border-radius: 999px; box-shadow: 0 0 14px 2px rgba(125, 242, 176, 0.6); animation: mksc-cam-sweep 1.9s ease-in-out infinite; } @keyframes mksc-cam-sweep { 0%, 100% { top: 4px; } 50% { top: calc(100% - 6px); } } .mksc-cam-bar { position: absolute; left: 0; right: 0; bottom: 0; padding: 18px 16px 16px; background: linear-gradient(to top, rgba(0, 0, 0, 0.78), transparent); display: flex; flex-direction: column; gap: 12px; align-items: center; } .mksc-cam-hint { color: rgba(255, 255, 255, 0.9); font-size: 13.5px; text-align: center; } .mksc-cam-acts { display: flex; gap: 10px; } .mksc-cam-btn { padding: 10px 18px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.3); background: rgba(255, 255, 255, 0.12); color: #F7F5F0; font-size: 13.5px; font-weight: 600; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); } .mksc-cam-btn.is-on { background: #7DF2B0; color: #0A0F0D; border-color: #7DF2B0; } .mksc-cam-btn.is-close { background: rgba(255, 255, 255, 0.92); color: #0A0F0D; border-color: transparent; }
  @media (prefers-reduced-motion:reduce){.mksc-cam,.mksc-cam-laser{animation:none}}`;
  document.head.appendChild(s);
}
