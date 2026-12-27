/* Boutique en ligne · « Relier » : chaque pièce d'un site sur mesure, reliée à
 * son article de caisse.
 *
 * Le site (Vogue Home) a été construit à partir de photos : une pièce y a une
 * belle image détourée et un nom propre, mais pas de prix ni de stock. La caisse
 * a les prix, le stock et les codes-barres, sous des noms de fournisseur
 * (« R1449RBLO »). L'équipe voit la photo de la pièce, cherche l'article (son
 * nom, son code, ou en scannant l'étiquette de l'objet posé devant elle) et les
 * relie. Dès lors :
 *   · le site lit le prix et le stock de la caisse (GET /api/shop/catalog) ;
 *   · une commande du site devient une vente de cet article (/api/shop/orders) ;
 *   · la photo du site devient celle de l'article, en caisse et au tableau de
 *     bord, et l'article peut prendre le nom du site (son code reste lisible).
 *
 * Les liens vivent dans le document de magasin `weblinks`
 * (functions/api/shop/_links.js), jamais dans le catalogue : la caisse n'a
 * rien de nouveau à connaître. La liste des pièces est celle que le site publie
 * lui-même (<site>/pieces.json, écrit par son tools/build-pages.py).
 *
 * Chargé avant boutique-web-orders.js (assets/pages-pro.js › LAZY_SECTIONS),
 * qui dessine l'onglet par window.KiwiWebLink.body() et .wire(). */
(() => {
  'use strict';
  if (!window.Kiwi) return;
  const { toast } = window.Kiwi;
  /* Les gestes de l'onglet. boutique-web-orders.js les inscrit dans Kiwi.handlers
     (le registre paresseux exige que le morceau principal les nomme). */
  const act = {};
  const L = (fr, en, ar) => { const l = window.KiwiI18n?.getLang?.(); return l === 'en' ? en : l === 'ar' ? ar : fr; };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => window.KiwiNumber?.format(n, { maximumFractionDigits: 0 }) ?? String(Math.round(n));
  const madOf = (v) => num(Number(v) || 0) + ' MAD';
  const CAT = () => window.KiwiBoutiqueCatalog || null;
  const MAX_LOT = 24;

  /* Material Symbols, Outlined 400 (assets/icons/material/). */
  const P = {
    expand: 'M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z',
    link: 'M440-280H280q-83 0-141.5-58.5T80-480q0-83 58.5-141.5T280-680h160v80H280q-50 0-85 35t-35 85q0 50 35 85t85 35h160v80ZM320-440v-80h320v80H320Zm200 160v-80h160q50 0 85-35t35-85q0-50-35-85t-85-35H520v-80h160q83 0 141.5 58.5T880-480q0 83-58.5 141.5T680-280H520Z',
    search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
    scan: 'M40-120v-200h80v120h120v80H40Zm680 0v-80h120v-120h80v200H720ZM160-240v-480h80v480h-80Zm120 0v-480h40v480h-40Zm120 0v-480h80v480h-80Zm120 0v-480h120v480H520Zm160 0v-480h40v480h-40Zm80 0v-480h40v480h-40ZM40-640v-200h200v80H120v120H40Zm800 0v-120H720v-80h200v200h-80Z',
    block: 'M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM480-160q54 0 104-17.5t92-50.5L228-676q-33 42-50.5 92T160-480q0 134 93 227t227 93Zm252-124q33-42 50.5-92T800-480q0-134-93-227t-227-93q-54 0-104 17.5T284-732l448 448ZM480-480Z',
    prev: 'M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z',
    next: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z',
    image: 'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm40-80h480L570-480 450-320l-90-120-120 160Zm-40 80v-560 560Z',
    check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
  };
  const ic = (k) => `<svg class="wl-i" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${P[k]}"/></svg>`;

  const st = {
    ctx: null, loading: false, loaded: false, error: '',
    site: '', links: {}, rev: 0,
    pieces: [], piecesError: '',
    filter: 'todo', col: 'all', q: '', cur: '',
    cq: '', pick: '', pickV: '', lot: 1, rename: null, changing: false, busy: false,
  };
  const merchant = () => (st.ctx && st.ctx.slug) || '';
  const rerender = () => { if (st.ctx && st.ctx.render) st.ctx.render(); };

  /* ── les données ── */
  async function loadDoc() {
    const asked = merchant();
    const r = await fetch('/api/store?feature=weblinks&merchant=' + encodeURIComponent(merchant()), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.ok === false) throw new Error((j && j.error) || String(r.status));
    if (asked !== merchant()) return; /* on a changé d'établissement pendant la lecture */
    const d = j.data && typeof j.data === 'object' ? j.data : {};
    st.site = typeof d.site === 'string' ? d.site : '';
    st.links = d.links && typeof d.links === 'object' ? d.links : {};
    st.rev = Number(j.rev) || 0;
  }
  async function loadPieces() {
    st.pieces = []; st.piecesError = '';
    if (!st.site) return;
    try {
      const r = await fetch(st.site + 'pieces.json', { cache: 'no-cache' });
      const j = r.ok ? await r.json() : null;
      const list = j && Array.isArray(j.pieces) ? j.pieces : null;
      if (!list) throw new Error('pieces');
      st.pieces = list.filter((p) => p && typeof p.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(p.slug) && p.name);
    } catch (_) {
      st.piecesError = L('La liste des pièces du site ne se lit pas à cette adresse.', 'The site’s piece list cannot be read at this address.', 'تعذّرت قراءة قائمة قطع الموقع من هذا العنوان.');
    }
  }
  async function load() {
    if (st.loading) return;
    st.loading = true; st.error = '';
    const asked = merchant();
    try { await loadDoc(); await loadPieces(); }
    catch (e) { st.error = String(e && e.message || e); }
    st.loading = false;
    if (asked !== merchant()) { rerender(); return; }
    st.loaded = true;
    if (!st.cur) st.cur = (visible()[0] || {}).slug || '';
    rerender();
  }

  /* Un changement de liens s'écrit comme une opération : si quelqu'un d'autre a
     relié une pièce entre-temps (409 stale), on relit et on la rejoue. */
  async function save(op, site) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const links = JSON.parse(JSON.stringify(st.links || {}));
      op(links);
      const data = { site: site != null ? site : st.site, links };
      let r = null, j = null;
      try {
        r = await fetch('/api/store', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ feature: 'weblinks', merchant: merchant(), data, baseRev: st.rev }) });
        j = await r.json().catch(() => null);
      } catch (_) { r = null; }
      if (r && r.ok && j && j.ok !== false) { st.links = links; st.site = data.site; st.rev = Number(j.rev) || st.rev + 1; return { ok: true }; }
      if (r && r.status === 409 && j && j.error === 'stale' && attempt === 0) { try { await loadDoc(); } catch (_) { return { ok: false }; } continue; }
      return { ok: false, status: r ? r.status : 0 };
    }
    return { ok: false };
  }
  function saveFailed(out) {
    toast(out.status === 403 ? L('Seul le propriétaire peut relier les pièces', 'Only the owner can link pieces', 'يمكن للمالك فقط ربط القطع')
      : L('Lien non enregistré', 'Link not saved', 'لم يُحفظ الربط'), { type: 'error', desc: out.status === 403 ? '' : L('Vérifiez la connexion et réessayez.', 'Check the connection and try again.', 'تحقّق من الاتصال وأعد المحاولة.') });
  }

  /* ── les pièces du site ── */
  const linkOf = (slug) => (st.links || {})[slug] || null;
  const stateOf = (slug) => { const l = linkOf(slug); return !l ? 'todo' : l.x ? 'skip' : 'done'; };
  const fold = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function visible() {
    const q = fold(st.q);
    return st.pieces.filter((p) => stateOf(p.slug) === st.filter && (st.col === 'all' || p.col === st.col)
      && (!q || fold([p.name, p.brand, p.ref, p.slug].join(' ')).includes(q)));
  }
  const pieceBy = (slug) => st.pieces.find((p) => p.slug === slug) || null;
  const imgOf = (p, small) => st.site + String((small && p.thumb) || p.img || ('img/p/' + p.slug + '.webp')).replace(/^\/+/, '');
  function counts() {
    const c = { todo: 0, done: 0, skip: 0 };
    st.pieces.forEach((p) => { c[stateOf(p.slug)]++; });
    return c;
  }

  /* ── le catalogue de la caisse ── */
  const products = () => { const C = CAT(); try { return C && C.listProducts ? C.listProducts({ includeArchived: false }) || [] : []; } catch (_) { return []; } };
  const variantsOf = (pid) => { const C = CAT(); try { return C && C.listVariants ? C.listVariants(pid) || [] : []; } catch (_) { return []; } };
  const productBy = (pid) => products().find((p) => p.id === pid) || null;
  const stockOf = (pid) => variantsOf(pid).reduce((n, v) => n + Math.max(0, Number(v.stock) || 0), 0);
  const codesOf = (pid) => variantsOf(pid).flatMap((v) => (v.barcodes || []).map((b) => String(b.code || '')).concat(v.sku ? [String(v.sku)] : [])).filter(Boolean);
  /* Les pièces du site déjà reliées à cet article. */
  function usedBy(pid, except) {
    return Object.entries(st.links || {}).filter(([s, l]) => l && l.p === pid && s !== except).map(([s]) => (pieceBy(s) || { name: s }).name);
  }

  const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'pour', 'avec', 'sur', 'un', 'une', 'set', 'lot', 'the', 'of', 'and', 'pieces', 'piece']);
  const words = (v) => fold(v).split(' ').filter((w) => w && !STOP.has(w) && (w.length >= 3 || /^\d+$/.test(w)));
  let index = null, indexKey = '';
  function catalogueIndex() {
    const list = products();
    const key = list.length + ':' + (list[0] && list[0].id) + ':' + (list[list.length - 1] && list[list.length - 1].id);
    if (index && indexKey === key) return index;
    const C = CAT();
    const catName = (id) => { try { return ((C.listCategories && C.listCategories()) || []).find((c) => c.id === id)?.name || ''; } catch (_) { return ''; } };
    index = list.map((p) => {
      const codes = codesOf(p.id);
      return { p, w: new Set(words([p.name, p.marque, p.motif, catName(p.categoryId)].join(' '))), all: fold([p.name, p.marque, codes.join(' ')].join(' ')), codes: codes.map(fold) };
    });
    indexKey = key;
    return index;
  }
  /* Les articles qui ressemblent le plus à la pièce : sa référence fournisseur
     d'abord, puis les mots du nom, la marque et le prix affiché sur le site. */
  function suggest(piece) {
    if (!piece) return [];
    const own = words([piece.name, piece.brand].join(' '));
    const extra = words(piece.sub || '');
    const ref = fold(piece.ref || '');
    const brand = fold(piece.brand || '');
    return catalogueIndex().map((x) => {
      let s = 0;
      if (ref && (x.all.includes(ref) || x.codes.includes(ref))) s += 20;
      own.forEach((w) => { if (x.w.has(w)) s += /^\d+$/.test(w) ? 2 : 3; else if (w.length >= 5 && [...x.w].some((y) => y.length >= 5 && y.slice(0, 5) === w.slice(0, 5))) s += 1.5; });
      extra.forEach((w) => { if (x.w.has(w)) s += 0.5; });
      if (brand && fold(x.p.marque) === brand) s += 2;
      const price = Number(piece.price), mine = Number(x.p.priceMAD);
      if (s > 0 && price > 0 && mine > 0) { const d = Math.abs(price - mine) / price; if (d <= 0.02) s += 3; else if (d <= 0.15) s += 1; }
      if (s > 0 && stockOf(x.p.id) > 0) s += 0.5;
      return { p: x.p, s };
    }).filter((r) => r.s >= 3).sort((a, b) => b.s - a.s).slice(0, 8).map((r) => r.p);
  }
  function search(q) {
    const C = CAT();
    if (!C || !C.listProducts) return [];
    try { return (C.listProducts({ includeArchived: false, q }) || []).slice(0, 40); } catch (_) { return []; }
  }

  /* ── dessin ── */
  function css() {
    if (document.getElementById('wl-css')) return;
    const s = document.createElement('style');
    s.id = 'wl-css';
    s.textContent = `
.wl{display:grid;gap:16px}
.wl-i{width:18px;height:18px;flex:0 0 auto}
.wl-top{margin-bottom:16px}
.wl-prog{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--ink-2,#3a4440)}
.wl-bar{width:160px;height:6px;border-radius:99px;background:var(--surface-2,rgba(10,15,13,.08));overflow:hidden}
.wl-bar i{display:block;height:100%;background:var(--atlas,#0B6E4F)}
.wl-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wl-tools select,.wl-tools input,.wl-cat input,.wl-site input{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.16));font:inherit;font-size:14px;background:var(--paper,#F7F5F0);color:inherit}
.wl-work{display:grid;grid-template-columns:minmax(240px,1fr) minmax(300px,1.25fr);gap:16px;align-items:start}
.wl .kpg-toolbar select{min-height:44px;border-radius:12px;max-width:280px}
.wl-card{display:grid;gap:12px}
.wl-piece figure{margin:0;aspect-ratio:1;border-radius:12px;background:var(--n-100,#EFEBE3);display:grid;place-items:center;overflow:hidden}
.wl-piece figure img{width:88%;height:88%;object-fit:contain}
.wl-piece h3{margin:0;font-size:18px;font-weight:600}
.wl-piece .wl-meta{font-size:13px;color:var(--ink-3,#667);line-height:1.5}
.wl-nav{display:flex;gap:8px;align-items:center;justify-content:space-between}
.wl-nav .kb{display:inline-flex;align-items:center;gap:6px}
.wl-cat{display:grid;gap:10px}.wl-work>.wl-card{margin-top:0}
.wl-list{display:grid;gap:6px;max-height:420px;overflow:auto}
.wl-row{display:flex;gap:10px;align-items:center;width:100%;text-align:start;border:1px solid transparent;border-radius:12px;background:transparent;padding:8px;font:inherit;color:inherit;cursor:pointer;min-height:56px}
.wl-row:hover{background:var(--surface-2,rgba(10,15,13,.04))}
.wl-row.on{border-color:var(--atlas,#0B6E4F);background:rgba(11,110,79,.06)}
.wl-row img,.wl-row .wl-ph{width:44px;height:44px;border-radius:8px;object-fit:cover;background:var(--surface-2,rgba(10,15,13,.06));flex:0 0 auto;display:grid;place-items:center;color:var(--ink-3,#667)}
.wl-row .wl-n{flex:1;min-width:0;font-size:14px;line-height:1.35}
.wl-row .wl-n small{display:block;color:var(--ink-3,#667);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wl-row .wl-n small.wl-warn{color:#8A5A00;white-space:normal}
.wl-row .wl-p{font-weight:600;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.wl-sub{font-size:12px;font-weight:600;color:var(--ink-3,#667);margin:4px 0 0}
.wl-pick{border-top:1px solid var(--line,rgba(10,15,13,.12));padding-top:12px;display:grid;gap:10px;font-size:13px}
.wl-pick .wl-f{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
.wl-pick select,.wl-pick input[type=number]{min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.16));font:inherit;background:#FDFCF9}
.wl-pick input[type=number]{width:80px}
.wl-acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.wl-acts .kb{display:inline-flex;align-items:center;gap:6px}
.wl-done{display:flex;gap:12px;align-items:center;padding:12px;border-radius:12px;background:rgba(11,110,79,.07)}
.wl-done img{width:52px;height:52px;border-radius:8px;object-fit:cover}
.wl-done div{flex:1;font-size:14px}
.wl-done small{display:block;color:var(--ink-3,#667);font-size:12px}
.wl-sum{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;margin-bottom:8px}.wl-sum::-webkit-details-marker{display:none}.wl-sum .wl-i{transition:transform .2s}details[open]>.wl-sum .wl-i{transform:rotate(180deg)}
.wl-note{font-size:13px;color:var(--ink-2,#3a4440);line-height:1.5;max-width:72ch;margin:0}
.wl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.wl-grid button{border:1px solid var(--line,rgba(10,15,13,.1));border-radius:10px;background:var(--n-100,#EFEBE3);padding:6px;cursor:pointer;display:grid;gap:4px;font:inherit;font-size:12px;color:var(--ink-2,#3a4440);text-align:center}
.wl-grid button.on{border-color:var(--atlas,#0B6E4F);box-shadow:0 0 0 2px rgba(11,110,79,.25)}
.wl-grid img{width:100%;aspect-ratio:1;object-fit:contain;font-size:0}
.wl-grid span{overflow-wrap:anywhere;line-height:1.3;min-width:0;text-align:start}
.wl-grid button{min-width:0;overflow:hidden;grid-template-columns:minmax(0,1fr)}
.wl-site{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wl-site input{flex:1;min-width:240px}
@media (min-width:861px){.kpg .wl-work>.kpg-card+.kpg-card{margin-top:0}}
@media (max-width:860px){.wl-work{grid-template-columns:1fr}.wl-bar{width:100px}}
`;
    document.head.appendChild(s);
  }

  function siteForm() {
    return `<section class="kpg-card wl-card"><b>${esc(L('L’adresse du site', 'The site address', 'عنوان الموقع'))}</b>
      <p class="wl-note">${esc(L('Kiwi y lit la liste des pièces du site et leurs photos. Elle se change à tout moment, les liens restent.', 'Kiwi reads the site’s pieces and their photos there. It can change at any time; the links stay.', 'يقرأ Kiwi من هناك قائمة قطع الموقع وصورها. يمكن تغييره في أي وقت، وتبقى الروابط.'))}</p>
      <div class="wl-site"><input type="url" data-wl-site value="${esc(st.site || (st.ctx && st.ctx.site) || '')}" aria-label="${esc(L('Adresse du site', 'Site address', 'عنوان الموقع'))}" placeholder="https://"><button type="button" class="kb sm" data-action="wl-site-save">${esc(L('Enregistrer', 'Save', 'حفظ'))}</button></div>
      ${st.piecesError ? `<p class="wl-note" role="alert">${esc(st.piecesError)}</p>` : ''}</section>`;
  }

  function rowHtml(p, piece) {
    const stock = stockOf(p.id);
    const codes = codesOf(p.id).slice(0, 2).join(' · ');
    const other = usedBy(p.id, piece && piece.slug);
    return `<button type="button" class="wl-row${st.pick === p.id ? ' on' : ''}" data-action="wl-pick" data-arg="${esc(p.id)}">
      ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<span class="wl-ph">${ic('image')}</span>`}
      <span class="wl-n">${esc(p.name)}<small>${esc([p.marque, codes, stock > 0 ? L('stock', 'stock', 'المخزون') + ' ' + num(stock) : L('épuisé', 'sold out', 'نفد')].filter(Boolean).join(' · '))}</small>${other.length ? `<small class="wl-warn">${esc(L('Déjà reliée à', 'Already linked to', 'مربوطة مسبقًا بـ') + ' ' + other.join(', '))}</small>` : ''}</span>
      <span class="wl-p">${esc(madOf(p.priceMAD))}</span></button>`;
  }

  function results(piece) {
    if (!CAT()) return `<div class="kx-empty"><h3>${esc(L('Le catalogue de la caisse n’est pas encore chargé. Patientez puis réessayez.', 'The till catalogue is not loaded yet. Wait, then try again.', 'لم يتم تحميل كتالوج الصندوق بعد. انتظر ثم أعد المحاولة.'))}</h3></div>`;
    const q = st.cq.trim();
    const list = q ? search(q) : suggest(piece);
    const head = q ? L('Résultats', 'Results', 'النتائج') : L('Suggestions', 'Suggestions', 'اقتراحات');
    const empty = q ? L('Aucun article ne correspond. Essayez le code fournisseur ou scannez l’étiquette.', 'No item matches. Try the supplier code or scan the label.', 'لا يوجد منتج مطابق. جرّب رمز المورّد أو امسح الملصق.')
      : L('Pas de suggestion. Cherchez par nom, code ou code-barres.', 'No suggestion. Search by name, code or barcode.', 'لا اقتراحات. ابحث بالاسم أو الرمز أو الباركود.');
    return `<p class="wl-sub">${esc(head)}</p>${list.length ? `<div class="wl-list">${list.map((p) => rowHtml(p, piece)).join('')}</div>` : `<p class="wl-note">${esc(empty)}</p>`}${pickPanel(piece)}`;
  }

  /* Un nom de caisse qui est un code de fournisseur : pas de minuscules, ou des chiffres collés aux lettres. */
  const codeLike = (name) => { const s = String(name || ''); return !/[a-zà-ÿ]/.test(s) || /[A-Za-z]\d|\d[A-Za-z]/.test(s); };

  function pickPanel(piece) {
    const p = st.pick && productBy(st.pick);
    if (!p || !piece) return '';
    const vs = variantsOf(p.id);
    const vLabel = (v) => [v.size && v.size !== 'TU' ? v.size : '', v.colorLabel || v.colorFamily || v.colorId || ''].filter(Boolean).join(' · ') || L('Unique', 'Single', 'واحد');
    const vSel = vs.length > 1 ? `<label>${esc(L('Déclinaison', 'Variant', 'النوع'))} <select data-wl-v><option value="">${esc(L('Choisir…', 'Choose…', 'اختر…'))}</option>${vs.map((v) => `<option value="${esc(v.id)}"${st.pickV === v.id ? ' selected' : ''}>${esc(vLabel(v))} · ${esc(L('stock', 'stock', 'المخزون'))} ${esc(num(Math.max(0, Number(v.stock) || 0)))}</option>`).join('')}</select></label>` : '';
    const price = Number(piece.price), mine = Number(p.priceMAD) * Math.max(1, st.lot);
    const priceNote = price > 0 && Math.abs(price - mine) >= 1
      ? `<p class="wl-note">${esc(L('Le site affichait ' + madOf(price) + ', la caisse dit ' + madOf(mine) + ' : c’est le prix de la caisse qui comptera.', 'The site showed ' + madOf(price) + ', the till says ' + madOf(mine) + ': the till price is the one that counts.', 'كان الموقع يعرض ' + madOf(price) + '، والصندوق يقول ' + madOf(mine) + ': سعر الصندوق هو المعتمد.'))}</p>` : '';
    return `<div class="wl-pick" data-wl-pick>
      <b>${esc(p.name)}</b>
      <div class="wl-f">${vSel}
        <label>${esc(L('Pièces de caisse par pièce du site', 'Till pieces per site piece', 'قطع الصندوق لكل قطعة في الموقع'))} <input type="number" min="1" max="${MAX_LOT}" step="1" value="${esc(st.lot)}" data-wl-lot></label>
        <label><input type="checkbox" data-wl-rename${(st.rename == null ? codeLike(p.name) && st.lot === 1 : st.rename) ? ' checked' : ''}> ${esc(L('Donner à l’article le nom du site', 'Give the item the site’s name', 'إعطاء المنتج اسم الموقع'))}</label>
      </div>
      ${st.lot > 1 ? `<p class="wl-note">${esc(L('Lot : une pièce du site = ' + st.lot + ' articles de caisse, vendus ensemble.', 'Lot: one site piece = ' + st.lot + ' till items, sold together.', 'مجموعة: قطعة واحدة في الموقع = ' + st.lot + ' منتجات في الصندوق تُباع معًا.'))}</p>` : ''}
      ${priceNote}
      ${p.photo ? '' : `<p class="wl-note">${esc(L('La photo du site deviendra celle de l’article, en caisse aussi.', 'The site photo becomes the item’s photo, at the till too.', 'ستصبح صورة الموقع صورة المنتج، في الصندوق أيضًا.'))}</p>`}
    </div>`;
  }

  function body(ctx) {
    /* Un autre établissement : rien du précédent ne reste à l'écran ni ne part
       avec son enregistrement (site, liens, révision). */
    if (st.ctx && st.ctx.slug !== ctx.slug) Object.assign(st, { loaded: false, error: '', site: '', links: {}, rev: 0, pieces: [], piecesError: '', cur: '', col: 'all', q: '', cq: '', pick: '', pickV: '', lot: 1, rename: null, changing: false });
    st.ctx = ctx;
    css();
    if (!st.loaded) { if (!st.loading) load(); return `<div class="kx-empty"><h3>${esc(L('Chargement…', 'Loading…', 'جارٍ التحميل…'))}</h3></div>`; }
    if (st.error) return `<div class="kx-empty" role="alert"><h3>${esc(L('Les liens ne se lisent pas pour l’instant.', 'The links cannot be read right now.', 'تعذّرت قراءة الروابط حاليًا.'))}</h3><button type="button" class="kb" data-action="wl-retry">${esc(L('Réessayer', 'Try again', 'أعد المحاولة'))}</button></div>`;
    if (!st.site || !st.pieces.length) return `<div class="wl">${intro()}${siteForm()}</div>`;
    const c = counts(), total = st.pieces.length;
    const list = visible();
    if (!list.some((p) => p.slug === st.cur)) st.cur = (list[0] || {}).slug || '';
    const piece = pieceBy(st.cur);
    const at = list.findIndex((p) => p.slug === st.cur);
    const cols = [...new Map(st.pieces.map((p) => [p.col, p.colName || p.col])).entries()];
    const seg = (k, label, n) => `<button type="button" data-kpg-item class="${st.filter === k ? 'on' : ''}" aria-pressed="${st.filter === k}" data-action="wl-filter" data-arg="${k}">${esc(label)} (${esc(num(n))})</button>`;
    return `<div class="wl" data-wl>
      ${intro()}
      <div class="wl-top"><div class="wl-prog"><div class="wl-bar" aria-hidden="true"><i style="width:${total ? Math.round(100 * c.done / total) : 0}%"></i></div><span>${esc(num(c.done))} / ${esc(num(total))} ${esc(L('pièces reliées', 'pieces linked', 'قطعة مربوطة'))}</span></div></div>
      <div class="kpg-toolbar" data-zone="toolbar"><div class="kpg-tabs" data-kpg-lens role="group" aria-label="${esc(L('Pièces', 'Pieces', 'القطع'))}">${seg('todo', L('À relier', 'To link', 'للربط'), c.todo)}${seg('done', L('Reliées', 'Linked', 'مربوطة'), c.done)}${seg('skip', L('Pas en caisse', 'Not in the till', 'غير موجودة'), c.skip)}</div><select data-wl-col aria-label="${esc(L('Collection', 'Collection', 'المجموعة'))}"><option value="all">${esc(L('Toutes les collections', 'All collections', 'كل المجموعات'))}</option>${cols.map(([id, name]) => `<option value="${esc(id)}"${st.col === id ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select><label class="kpg-search">${ic('search')}<input type="search" data-wl-q value="${esc(st.q)}" placeholder="${esc(L('Chercher une pièce du site', 'Search a site piece', 'ابحث عن قطعة في الموقع'))}" aria-label="${esc(L('Chercher une pièce du site', 'Search a site piece', 'ابحث عن قطعة في الموقع'))}"></label></div>
      ${piece ? workspace(piece, at, list.length) : `<div class="kx-empty"><p>${esc(st.filter === 'todo' ? L('Toutes les pièces de cette vue sont traitées.', 'Every piece in this view is done.', 'تمت معالجة كل القطع في هذا العرض.') : L('Aucune pièce ici.', 'No piece here.', 'لا توجد قطع هنا.'))}</p></div>`}
      ${list.length > 1 ? `<div class="wl-grid" role="list">${list.slice(0, 120).map((p) => `<button type="button" role="listitem" class="${p.slug === st.cur ? 'on' : ''}" data-action="wl-go" data-arg="${esc(p.slug)}"><img src="${esc(imgOf(p, true))}" alt="" loading="lazy"><span>${esc(p.name)}</span></button>`).join('')}</div>${list.length > 120 ? `<p class="wl-note">${esc(L('Les 120 premières sont affichées : filtrez par collection ou cherchez.', 'The first 120 are shown: filter by collection or search.', 'تُعرض أول 120: صفِّ حسب المجموعة أو ابحث.'))}</p>` : ''}` : ''}
      <details><summary class="wl-note wl-sum">${esc(L('Adresse du site', 'Site address', 'عنوان الموقع'))} · ${esc(st.site)}${ic('expand')}</summary>${siteForm()}</details>
    </div>`;
  }

  function intro() {
    return `<p class=\"wl-note\">${esc(L('Reliez chaque pièce du site à son article de caisse : le site prend alors son prix et son stock.', 'Link each site piece to its till item: the site then takes its price and stock.', 'اربط كل قطعة من الموقع بسلعتها في الصندوق: يأخذ الموقع ثمنها ومخزونها.'))}</p>`;
  }

  function workspace(piece, at, n) {
    const l = linkOf(piece.slug);
    const meta = [piece.colName || piece.col, piece.brand, piece.ref ? L('réf. ', 'ref. ', 'مرجع ') + piece.ref : '', piece.price > 0 ? L('affiché ', 'shown ', 'معروض ') + madOf(piece.price) : ''].filter(Boolean).join(' · ');
    const left = `<section class="kpg-card wl-card wl-piece" aria-label="${esc(L('Pièce du site', 'Site piece', 'قطعة الموقع'))}">
      <figure><img src="${esc(imgOf(piece))}" alt="${esc(piece.name)}"></figure>
      <h3>${esc(piece.name)}</h3>
      <div class="wl-meta">${esc(meta)}${piece.sub ? '<br>' + esc(piece.sub) : ''}</div>
      <div class="wl-nav"><button type="button" class="kb sm" data-action="wl-step" data-arg="-1"${at <= 0 ? ' disabled' : ''}>${ic('prev')}${esc(L('Précédente', 'Previous', 'السابقة'))}</button><span class="wl-meta">${esc(num(at + 1))} / ${esc(num(n))}</span><button type="button" class="kb sm" data-action="wl-step" data-arg="1"${at >= n - 1 ? ' disabled' : ''}>${esc(L('Suivante', 'Next', 'التالية'))}${ic('next')}</button></div>
    </section>`;
    let right;
    if (l && l.p && !st.changing) {
      const p = productBy(l.p);
      right = `<section class="kpg-card wl-card"><p class="wl-sub">${esc(L('Reliée à', 'Linked to', 'مربوطة بـ'))}</p>
        ${p ? `<div class="wl-done">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : ''}<div>${esc(p.name)}<small>${esc([madOf(Number(p.priceMAD) * (l.n || 1)) + (l.n > 1 ? ' · ' + L('lot de ', 'lot of ', 'مجموعة من ') + l.n : ''), L('stock', 'stock', 'المخزون') + ' ' + num(stockOf(p.id)), codesOf(p.id)[0] || ''].filter(Boolean).join(' · '))}</small></div></div>`
          : `<p class="wl-note">${esc(L('L’article relié n’est plus dans le catalogue de la caisse. Reliez la pièce à nouveau.', 'The linked item is no longer in the till catalogue. Link the piece again.', 'لم يعد المنتج المربوط في كتالوج الصندوق. اربط القطعة من جديد.'))}</p>`}
        <div class="wl-acts"><button type="button" class="kb sm" data-action="wl-unlink">${esc(L('Délier', 'Unlink', 'فك الربط'))}</button><button type="button" class="kb sm" data-action="wl-change">${esc(L('Changer d’article', 'Change item', 'تغيير المنتج'))}</button></div></section>`;
    } else {
      right = `<section class="kpg-card wl-card wl-cat" aria-label="${esc(L('Article de la caisse', 'Till item', 'منتج الصندوق'))}">
        ${l && l.x ? `<p class="wl-note">${esc(L('Marquée « pas en caisse ». Reliez-la si l’article arrive.', 'Marked “not in the till”. Link it if the item arrives.', 'معلّمة «غير موجودة في الصندوق». اربطها إذا وصل المنتج.'))}</p>` : ''}
        <label class="kpg-search wl-q">${ic('scan')}<input type="search" data-wl-cq value="${esc(st.cq)}" enterkeyhint="search" autocomplete="off" placeholder="${esc(L('Nom, code ou code-barres · ou scannez l’étiquette', 'Name, code or barcode · or scan the label', 'الاسم أو الرمز أو الباركود · أو امسح الملصق'))}" aria-label="${esc(L('Chercher un article de la caisse', 'Search a till item', 'ابحث عن منتج في الصندوق'))}"></label>
        <div data-wl-results>${results(piece)}</div>
        <div class="wl-acts">
          ${l && l.x ? '' : `<button type="button" class="kb sm" data-action="wl-skip">${ic('block')}${esc(L('Pas en caisse', 'Not in the till', 'غير موجودة'))}</button>`}
          ${st.changing ? `<button type="button" class="kb sm" data-action="wl-change">${esc(L('Annuler', 'Cancel', 'إلغاء'))}</button>` : ''}
          <button type="button" class="kb sm" data-action="wl-link" data-activation="write"${st.pick && !st.busy ? '' : ' disabled'}>${ic('link')}${esc(st.busy ? L('Liaison…', 'Linking…', 'جارٍ الربط…') : L('Relier', 'Link', 'ربط'))}</button>
        </div></section>`;
    }
    return `<div class="wl-work">${left}${right}</div>`;
  }

  /* Les champs : la frappe ne repeint que ce qui en dépend, le curseur reste. */
  function wire(root) {
    if (!root || !root.querySelector('[data-wl]')) return;
    syncLinkButton(root);
    const box = () => root.querySelector('[data-wl-results]');
    const paintResults = () => { const b = box(); if (b) b.innerHTML = results(pieceBy(st.cur)); syncLinkButton(root); };
    const cq = root.querySelector('[data-wl-cq]');
    if (cq) {
      cq.addEventListener('input', () => { st.cq = cq.value; paintResults(); });
      /* Une douchette tape le code puis Entrée : le code-barres choisit l'article tout seul. */
      cq.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const code = cq.value.trim();
        const C = CAT();
        const hit = code && C && C.findByBarcode ? C.findByBarcode(code) : null;
        if (hit && hit.product) { choose(hit.product.id, hit.variant && hit.variant.id); st.cq = ''; cq.value = ''; paintResults(); return; }
        const list = search(code);
        if (list.length === 1) { choose(list[0].id); paintResults(); }
      });
      if (!st.cq) { try { cq.focus({ preventScroll: true }); } catch (_) {} }
    }
    const q = root.querySelector('[data-wl-q]');
    if (q) q.addEventListener('input', () => {
      st.q = q.value; const at = q.selectionStart;
      rerender();
      const again = document.querySelector('[data-wl-q]');
      if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (_) {} }
    });
    const col = root.querySelector('[data-wl-col]');
    if (col) col.addEventListener('change', () => { st.col = col.value; st.cur = ''; resetPick(); rerender(); });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-wl-v]')) { st.pickV = e.target.value; syncLinkButton(root); }
      if (e.target.matches('[data-wl-rename]')) st.rename = !!e.target.checked;
      if (e.target.matches('[data-wl-lot]')) { st.lot = Math.min(MAX_LOT, Math.max(1, Math.round(Number(e.target.value)) || 1)); paintResults(); }
    });
  }
  function syncLinkButton(root) {
    const b = root.querySelector('[data-action="wl-link"]');
    if (!b) return;
    const p = st.pick && productBy(st.pick);
    const needV = p && variantsOf(p.id).length > 1 && !st.pickV;
    b.disabled = !p || needV || st.busy;
  }
  function choose(pid, vid) {
    if (st.pick !== pid) { st.rename = null; st.lot = lotFor(pieceBy(st.cur), productBy(pid)); }
    st.pick = pid;
    const vs = variantsOf(pid);
    st.pickV = vid || (vs.length === 1 ? vs[0].id : '');
  }
  /* Sur le site, `pack` dit « coffret pour 6 », au prix du coffret. En caisse,
     ce coffret est soit UN article (au prix du site : lot 1), soit six tasses
     vendues à l'unité (à un sixième du prix : lot 6). Le prix tranche. */
  function lotFor(piece, p) {
    const pack = Math.min(MAX_LOT, Math.max(1, Number(piece && piece.pack) || 1));
    const site = Number(piece && piece.price), mine = Number(p && p.priceMAD);
    if (pack === 1 || !(site > 0) || !(mine > 0)) return 1;
    return Math.abs(mine * pack - site) < Math.abs(mine - site) ? pack : 1;
  }
  function resetPick() {
    st.pick = ''; st.pickV = ''; st.cq = ''; st.changing = false; st.rename = null;
    st.lot = 1;
  }
  function goTo(slug) { st.cur = slug; resetPick(); rerender(); }
  function nextTodo() {
    const list = visible();
    const at = list.findIndex((p) => p.slug === st.cur);
    return (list[at + 1] || list[at - 1] || list.find((p) => p.slug !== st.cur) || {}).slug || '';
  }

  /* La photo du site, posée sur le fond papier de Kiwi (la caisse n'aime pas
     la transparence), en JPEG de 900 px, puis envoyée dans le stockage photo. */
  async function sitePhoto(piece) {
    /* Envoyée sous CE magasin (merchant), pas sous celui qu'OrderPro devine :
       /api/media n'accepte qu'un magasin nommé et tenu par le propriétaire. */
    const up = async (file) => {
      const r = await fetch('/api/media?name=' + encodeURIComponent(file.name) + '&merchant=' + encodeURIComponent(merchant()), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file,
      });
      const j = await r.json().catch(() => null);
      return r.ok && j && j.ok ? j : { ok: false, error: (j && j.error) || 'http-' + r.status };
    };
    const r = await fetch(imgOf(piece), { mode: 'cors' });
    if (!r.ok) throw new Error('photo-' + r.status);
    const blob = await r.blob();
    const bmp = await createImageBitmap(blob);
    const edge = 900, scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#F7F5F0'; g.fillRect(0, 0, w, h);
    g.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const jpg = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
    if (!jpg) throw new Error('encode');
    const file = new File([jpg], piece.slug + '.jpg', { type: 'image/jpeg' });
    const out = await up(file);
    if (!out || !out.ok || !out.url) throw new Error((out && out.error) || 'upload');
    return out.url;
  }

  /* ── les gestes ── */
  const argOf = (el, arg) => (typeof el === 'string' ? el : arg);
  act['wl-retry'] = () => { st.loaded = false; st.error = ''; rerender(); };
  act['wl-site-save'] = async () => {
    const input = document.querySelector('[data-wl-site]');
    const raw = String(input && input.value || '').trim();
    let site = '';
    try { const u = new URL(raw); site = u.origin + (u.pathname.endsWith('/') ? u.pathname : u.pathname + '/'); } catch (_) { site = ''; }
    if (!site) { toast(L('Adresse invalide', 'Invalid address', 'عنوان غير صالح'), { type: 'error' }); return; }
    const out = await save(() => {}, site);
    if (!out.ok) { saveFailed(out); return; }
    await loadPieces();
    st.cur = (visible()[0] || {}).slug || '';
    resetPick();
    rerender();
  };
  act['wl-filter'] = (el, arg) => { const k = argOf(el, arg); st.filter = ['todo', 'done', 'skip'].includes(k) ? k : 'todo'; st.cur = ''; resetPick(); rerender(); };
  act['wl-go'] = (el, arg) => goTo(argOf(el, arg));
  act['wl-step'] = (el, arg) => {
    const list = visible(), at = list.findIndex((p) => p.slug === st.cur);
    const next = list[at + (Number(argOf(el, arg)) < 0 ? -1 : 1)];
    if (next) goTo(next.slug);
  };
  act['wl-pick'] = (el, arg) => {
    choose(argOf(el, arg));
    const root = document.querySelector('[data-wo-page]');
    const b = root && root.querySelector('[data-wl-results]');
    if (b) { b.innerHTML = results(pieceBy(st.cur)); syncLinkButton(root); } else rerender();
  };
  act['wl-change'] = () => { const was = st.changing; resetPick(); st.changing = !was; rerender(); };
  act['wl-link'] = async () => {
    const piece = pieceBy(st.cur), p = st.pick && productBy(st.pick);
    if (!piece || !p || st.busy) return;
    const vs = variantsOf(p.id);
    const v = st.pickV || (vs.length === 1 ? vs[0].id : '');
    if (!v) { toast(L('Choisissez la déclinaison', 'Choose the variant', 'اختر النوع'), { type: 'error' }); return; }
    const renameBox = document.querySelector('[data-wl-rename]');
    const rename = !!(renameBox && renameBox.checked);
    st.busy = true; rerender();
    try {
      const patch = { online: true };
      if (!p.photo) patch.photo = await sitePhoto(piece);
      if (rename) {
        const was = String(p.name || '').trim();
        /* Le code du fournisseur reste lisible sur le ticket et dans la recherche. */
        patch.name = (was && was.length <= 24 && fold(was) !== fold(piece.name) ? piece.name + ' · ' + was : piece.name).slice(0, 120);
      }
      const C = CAT();
      if (!C || !C.updateProduct || !C.updateProduct(p.id, patch)) throw new Error('catalog');
      const out = await save((links) => { links[piece.slug] = { p: p.id, v: vs.length === 1 ? '' : v, n: Math.min(MAX_LOT, Math.max(1, st.lot)) }; });
      st.busy = false;
      if (!out.ok) { saveFailed(out); rerender(); return; }
      toast(L('Pièce reliée', 'Piece linked', 'تم ربط القطعة'), { type: 'success', desc: piece.name + L(' → ', ' → ', ' ← ') + (patch.name || p.name) });
      const next = st.filter === 'todo' ? nextTodo() : st.cur;
      st.cur = next; resetPick(); rerender();
    } catch (e) {
      st.busy = false;
      const photo = String(e && e.message) !== 'catalog';
      toast(L('Pièce non reliée', 'Piece not linked', 'لم يتم ربط القطعة'), { type: 'error', desc: photo
        ? L('La photo du site n’a pas pu être copiée. Vérifiez la connexion et réessayez.', 'The site photo could not be copied. Check the connection and try again.', 'تعذّر نسخ صورة الموقع. تحقّق من الاتصال وأعد المحاولة.')
        : L('Le catalogue n’a pas accepté la modification.', 'The catalogue did not accept the change.', 'لم يقبل الكتالوج التعديل.') });
      rerender();
    }
  };
  act['wl-skip'] = async () => {
    const piece = pieceBy(st.cur);
    if (!piece) return;
    const out = await save((links) => { links[piece.slug] = { x: true }; });
    if (!out.ok) { saveFailed(out); return; }
    toast(L('Marquée « pas en caisse »', 'Marked “not in the till”', 'عُلّمت «غير موجودة»'), { type: 'success' });
    st.cur = st.filter === 'todo' ? nextTodo() : st.cur; resetPick(); rerender();
  };
  act['wl-unlink'] = async () => {
    const piece = pieceBy(st.cur);
    if (!piece) return;
    const out = await save((links) => { delete links[piece.slug]; });
    if (!out.ok) { saveFailed(out); return; }
    toast(L('Pièce déliée', 'Piece unlinked', 'تم فك ربط القطعة'), { type: 'success', desc: L('Elle n’est plus en vente en ligne.', 'It is no longer sold online.', 'لم تعد معروضة للبيع عبر الإنترنت.') });
    st.cur = st.filter === 'done' ? nextTodo() : st.cur; resetPick(); rerender();
  };

  window.KiwiWebLink = { body, wire, suggest, act, _state: st };
})();
