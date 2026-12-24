/* ═════════════════════════════════════════════════════════════════════════════
 * Kiwi · l'éditeur de photo de la boutique en ligne
 * ---------------------------------------------------------------------------
 * Fondateur, 14 déc. 2026, devant la première galerie : « a small image
 * editor, like Shopify, allowing u to resize or select what to show and
 * select aspect ratio, ofc all of this for online shop not caisse ».
 *
 * Ce qu'il fait :
 *   · un FORMAT, choisi dans une rangée de pastilles (Original, Carré 1:1,
 *     Portrait 4:5, Portrait 3:4, Paysage 16:9). Le dernier choisi est retenu
 *     pour la photo suivante : une boutique dont toutes les photos ont le même
 *     format a une grille propre ;
 *   · ce qui SE VOIT : on glisse la photo sous le cadre (souris, doigt,
 *     flèches du clavier), on zoome (curseur, molette, pincement, + et -) ;
 *   · une rotation d'un quart de tour, et « Réinitialiser ».
 *
 * Ce qu'il rend : un NOUVEAU fichier JPEG, recadré, au plus 2048 px de côté,
 * que la fiche envoie comme n'importe quelle photo (KiwiOrderPro.uploadMedia).
 * Le site reçoit donc une image prête, sans aucun calcul de son côté. Rien
 * n'est réglé sur la caisse : l'éditeur n'existe que dans la section des
 * photos de la boutique en ligne (assets/pages-pro/product-media.js).
 *
 * Contrat : editPhoto({ src, lang, ratio }) → Promise<null | { file, ratio }>.
 * ═════════════════════════════════════════════════════════════════════════════ */

const COPY = {
  fr: { title: 'Modifier la photo', sub: 'Pour la boutique en ligne seulement. La caisse ne change pas.', format: 'Format', original: 'Original', square: 'Carré', portrait: 'Portrait', landscape: 'Paysage',
    zoom: 'Zoom', zoomIn: 'Agrandir', zoomOut: 'Réduire', rotate: 'Tourner', reset: 'Réinitialiser', tip: 'Glissez la photo pour choisir ce qui se voit.',
    cancel: 'Annuler', save: 'Enregistrer', close: 'Fermer', loadFail: 'Cette photo ne s’ouvre pas. Réessayez ou choisissez-en une autre.', stage: 'Zone de recadrage' },
  en: { title: 'Edit photo', sub: 'For the online shop only. The till does not change.', format: 'Format', original: 'Original', square: 'Square', portrait: 'Portrait', landscape: 'Landscape',
    zoom: 'Zoom', zoomIn: 'Zoom in', zoomOut: 'Zoom out', rotate: 'Rotate', reset: 'Reset', tip: 'Drag the photo to choose what shows.',
    cancel: 'Cancel', save: 'Save', close: 'Close', loadFail: 'This photo won’t open. Try again or choose another one.', stage: 'Crop area' },
  ar: { title: 'تعديل الصورة', sub: 'للمتجر الإلكتروني فقط. الصندوق لا يتغيّر.', format: 'المقاس', original: 'الأصلي', square: 'مربّع', portrait: 'عمودي', landscape: 'أفقي',
    zoom: 'تكبير', zoomIn: 'تكبير', zoomOut: 'تصغير', rotate: 'تدوير', reset: 'إعادة الضبط', tip: 'اسحب الصورة لتختار ما يظهر.',
    cancel: 'إلغاء', save: 'حفظ', close: 'إغلاق', loadFail: 'تعذّر فتح هذه الصورة. أعد المحاولة أو اختر صورة أخرى.', stage: 'منطقة القصّ' },
};
/* [clé, rapport largeur/hauteur (0 = celui de la photo), libellé, détail] */
const RATIOS = [['orig', 0, 'original', ''], ['1:1', 1, 'square', '1:1'], ['4:5', 4 / 5, 'portrait', '4:5'], ['3:4', 3 / 4, 'portrait', '3:4'], ['16:9', 16 / 9, 'landscape', '16:9']];
const RATIO_KEY = 'kiwiShopPhotoRatio';
/* Material Symbols (Outlined 400), byte for byte from assets/icons/material/
   (rotate_right, remove, add, undo, close). */
const ICON = {
  rotate: 'M522-80v-82q34-5 66.5-18t61.5-34l56 58q-42 32-88 51.5T522-80Zm-80 0Q304-98 213-199.5T122-438q0-75 28.5-140.5t77-114q48.5-48.5 114-77T482-798h6l-62-62 56-58 160 160-160 160-56-56 64-64h-8q-117 0-198.5 81.5T202-438q0 104 68 182.5T442-162v82Zm322-134-58-56q21-29 34-61.5t18-66.5h82q-5 50-24.5 96T764-214Zm76-264h-82q-5-34-18-66.5T706-606l58-56q32 39 51 86t25 98Z',
  minus: 'M200-440v-80h560v80H200Z',
  plus: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
  undo: 'M280-200v-80h284q63 0 109.5-40T720-420q0-60-46.5-100T564-560H312l104 104-56 56-200-200 200-200 56 56-104 104h252q97 0 166.5 63T800-420q0 94-69.5 157T564-200H280Z',
  close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
};
const icon = (k, n = 18) => `<svg viewBox="0 -960 960 960" width="${n}" height="${n}" fill="currentColor" aria-hidden="true" focusable="false"><path d="${ICON[k]}"/></svg>`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_OUT = 2048, ZMAX = 4;

function css() {
  if (document.getElementById('kpe-css')) return;
  const st = document.createElement('style');
  st.id = 'kpe-css';
  st.textContent = `
    .kpe { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; padding: 20px; background: color-mix(in srgb, #0A0F0D 62%, transparent); }
    .kpe-box { --kpe-bg: var(--paper, #F7F5F0); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; width: min(940px, 100%); max-height: 100%; overflow: hidden; border: 1px solid var(--n-200, #e4e1da); border-radius: 18px; background: var(--kpe-bg); color: var(--ink, #0A0F0D); box-shadow: 0 30px 80px -20px rgba(0,0,0,.45); font-family: var(--sans); }
    html[data-theme="dark"] .kpe-box, body[data-vexel-mode="dark"] .kpe-box { --kpe-bg: #0F1512; }
    .kpe-box:focus { outline: 0; }
    .kpe-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 18px 20px 12px; }
    .kpe-head h3 { margin: 0; font: 600 18px/1.25 var(--sans); letter-spacing: -0.015em; }
    .kpe-head p { margin: 3px 0 0; font-size: 12.5px; color: var(--n-500); }
    .kpe-x { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid var(--n-200); border-radius: 10px; background: transparent; color: var(--n-600); cursor: pointer; }
    .kpe-x:hover { color: var(--ink); border-color: var(--n-300, var(--n-200)); }
    .kpe-main { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 18px; min-height: 0; padding: 0 20px 16px; }
    .kpe-stage { position: relative; min-height: min(58vh, 540px); overflow: hidden; border-radius: 14px; background: repeating-conic-gradient(#1b211e 0% 25%, #161b18 0% 50%) 0 0 / 22px 22px; touch-action: none; cursor: grab; outline: 0; }
    .kpe-stage:focus-visible { box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas) 55%, transparent); }
    .kpe-stage.is-drag { cursor: grabbing; }
    .kpe-stage img { position: absolute; left: 0; top: 0; max-width: none; transform-origin: 0 0; user-select: none; -webkit-user-drag: none; pointer-events: none; }
    .kpe-frame { position: absolute; pointer-events: none; border: 2px solid #fff; border-radius: 2px; box-shadow: 0 0 0 9999px rgba(10,15,13,.58); transition: left 220ms, top 220ms, width 220ms, height 220ms; }
    .kpe-frame.is-instant { transition: none; }
    .kpe-frame::before, .kpe-frame::after { content: ''; position: absolute; inset: 0; opacity: 0; transition: opacity 160ms; background-image: linear-gradient(to right, rgba(255,255,255,.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.45) 1px, transparent 1px); background-size: 33.333% 33.333%; background-position: -1px -1px; }
    .kpe-stage.is-drag .kpe-frame::before { opacity: 1; }
    .kpe-msg { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; color: #fff; font-size: 13px; text-align: center; }
    .kpe-side { display: grid; align-content: start; gap: 18px; min-width: 0; }
    .kpe-l { margin: 0 0 8px; font: 600 12px var(--sans); color: var(--n-600); }
    .kpe-ratios { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    .kpe-ratio { position: relative; z-index: 1; display: grid; gap: 1px; justify-items: start; min-width: 0; padding: 8px 10px; border: 1px solid var(--n-200); border-radius: 10px; background: transparent; color: var(--n-700); font: 500 12.5px var(--sans); text-align: start; cursor: pointer; transition: border-color 140ms, color 140ms; }
    .kpe-ratio small { font-size: 11px; color: var(--n-500); font-variant-numeric: tabular-nums; }
    .kpe-ratio.on { border-color: var(--atlas); color: var(--atlas); box-shadow: inset 0 0 0 1px var(--atlas); }
    .kpe-ratio:focus-visible, .kpe-ib:focus-visible, .kpe-btn:focus-visible, .kpe-x:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; }
    .kpe-zoom { display: grid; grid-template-columns: 34px minmax(0, 1fr) 34px; align-items: center; gap: 6px; }
    .kpe-zoom input { width: 100%; accent-color: var(--atlas); }
    .kpe-ib { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid var(--n-200); border-radius: 10px; background: transparent; color: var(--n-700); cursor: pointer; }
    .kpe-ib:hover, .kpe-btn:hover { border-color: var(--atlas); color: var(--atlas); }
    .kpe-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .kpe-btn { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 12px; border: 1px solid var(--n-200); border-radius: 10px; background: transparent; color: var(--n-700); font: 500 12.5px var(--sans); cursor: pointer; }
    .kpe-tip { margin: 0; font-size: 12px; line-height: 1.45; color: var(--n-500); }
    .kpe-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--n-200); }
    .kpe-foot .kb { min-width: 110px; }
    @media (max-width: 720px) {
      .kpe { padding: 0; place-items: stretch; }
      .kpe-box { width: 100%; max-height: none; height: 100%; border-radius: 0; border: 0; }
      .kpe-main { grid-template-columns: 1fr; grid-template-rows: minmax(260px, 1fr) auto; overflow: auto; }
      .kpe-stage { min-height: 260px; }
      .kpe-ratios { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      .kpe-ratio { justify-items: center; padding: 7px 4px; text-align: center; font-size: 11.5px; }
    }
  `;
  document.head.appendChild(st);
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  try { if (new URL(src, location.href).origin !== location.origin) img.crossOrigin = 'anonymous'; } catch (_) { /* relative */ }
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});
/* The working picture: the source turned by `turns` quarter turns, on a canvas,
   so every measure below is in plain, unrotated pixels. */
function turned(img, turns) {
  const w = img.naturalWidth, h = img.naturalHeight, side = turns % 2;
  const c = document.createElement('canvas');
  c.width = side ? h : w; c.height = side ? w : h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // un détourage (PNG, WebP) se pose sur du blanc, comme sur le site
  g.translate(c.width / 2, c.height / 2); g.rotate(turns * Math.PI / 2); g.drawImage(img, -w / 2, -h / 2);
  return c;
}

export function editPhoto({ src, lang, ratio } = {}) {
  const t = COPY[lang] || COPY.fr;
  css();
  let saved = ratio || '';
  try { saved = saved || localStorage.getItem(RATIO_KEY) || ''; } catch (_) { /* private mode */ }
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'kpe';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'kpe-title');
    if (lang === 'ar') root.dir = 'rtl';
    root.innerHTML = `
      <div class="kpe-box" tabindex="-1">
        <div class="kpe-head"><div><h3 id="kpe-title">${esc(t.title)}</h3><p>${esc(t.sub)}</p></div>
          <button class="kpe-x" type="button" data-kpe-cancel aria-label="${esc(t.close)}">${icon('close')}</button></div>
        <div class="kpe-main">
          <div class="kpe-stage" data-kpe-stage tabindex="0" role="application" aria-label="${esc(t.stage)}" dir="ltr"><img alt="" data-kpe-img hidden /><div class="kpe-frame is-instant" data-kpe-frame hidden></div></div>
          <div class="kpe-side">
            <div><p class="kpe-l">${esc(t.format)}</p>
              <div class="kpe-ratios" role="radiogroup" aria-label="${esc(t.format)}" data-lens-demo>${RATIOS.map(([k, , label, d]) =>
                `<button class="kpe-ratio" type="button" role="radio" aria-checked="false" data-lens-item data-kpe-ratio="${k}">${esc(t[label])}${d ? `<small>${d}</small>` : ''}</button>`).join('')}</div></div>
            <div><p class="kpe-l">${esc(t.zoom)}</p>
              <div class="kpe-zoom"><button class="kpe-ib" type="button" data-kpe-zoom="-1" aria-label="${esc(t.zoomOut)}">${icon('minus')}</button>
                <input type="range" min="1" max="${ZMAX}" step="0.01" value="1" data-kpe-range aria-label="${esc(t.zoom)}" />
                <button class="kpe-ib" type="button" data-kpe-zoom="1" aria-label="${esc(t.zoomIn)}">${icon('plus')}</button></div></div>
            <div class="kpe-row"><button class="kpe-btn" type="button" data-kpe-rotate>${icon('rotate')}${esc(t.rotate)}</button>
              <button class="kpe-btn" type="button" data-kpe-reset>${icon('undo')}${esc(t.reset)}</button></div>
            <p class="kpe-tip">${esc(t.tip)}</p>
          </div>
        </div>
        <div class="kpe-foot"><button class="kb ghost" type="button" data-kpe-cancel>${esc(t.cancel)}</button><button class="kb atlas" type="button" data-kpe-save disabled>${esc(t.save)}</button></div>
      </div>`;
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    const stage = q('[data-kpe-stage]'), imgEl = q('[data-kpe-img]'), frameEl = q('[data-kpe-frame]'), range = q('[data-kpe-range]'), saveBtn = q('[data-kpe-save]');
    const back = document.activeElement;
    let source = null, work = null, turns = 0, key = RATIOS.some((r) => r[0] === saved) ? saved : 'orig';
    let F = { x: 0, y: 0, w: 0, h: 0 }, base = 1, zoom = 1, ox = 0, oy = 0;   // cadre (px de la scène), échelle « couvre », zoom, décalage de la photo dans le cadre

    const ratioOf = () => { const r = RATIOS.find((x) => x[0] === key)[1]; return r || (work ? work.width / work.height : 1); };
    const clamp = () => {
      const s = base * zoom, dw = work.width * s, dh = work.height * s;
      ox = Math.min(0, Math.max(F.w - dw, ox)); oy = Math.min(0, Math.max(F.h - dh, oy));
    };
    const draw = () => {
      if (!work) return;
      const s = base * zoom;
      imgEl.style.transform = `translate(${F.x + ox}px, ${F.y + oy}px) scale(${s})`;
      Object.assign(frameEl.style, { left: F.x + 'px', top: F.y + 'px', width: F.w + 'px', height: F.h + 'px' });
      range.value = String(zoom);
    };
    /* Le cadre le plus grand qui tient dans la scène au format choisi ; la
       photo le couvre toujours. `keep` garde le point regardé au centre. */
    const layout = (keep) => {
      if (!work) return;
      const W = stage.clientWidth, H = stage.clientHeight, pad = 28, r = ratioOf();
      let fw = W - pad * 2, fh = fw / r;
      if (fh > H - pad * 2) { fh = H - pad * 2; fw = fh * r; }
      const s0 = base * zoom, cx = keep ? (F.w / 2 - ox) / s0 : work.width / 2, cy = keep ? (F.h / 2 - oy) / s0 : work.height / 2;
      F = { x: (W - fw) / 2, y: (H - fh) / 2, w: fw, h: fh };
      base = Math.max(fw / work.width, fh / work.height);
      const s = base * zoom;
      ox = fw / 2 - cx * s; oy = fh / 2 - cy * s;
      clamp(); draw();
    };
    const setZoom = (z) => {
      const s0 = base * zoom, cx = (F.w / 2 - ox) / s0, cy = (F.h / 2 - oy) / s0;
      zoom = Math.max(1, Math.min(ZMAX, z));
      const s = base * zoom;
      ox = F.w / 2 - cx * s; oy = F.h / 2 - cy * s;
      clamp(); draw();
    };
    const paintRatios = () => root.querySelectorAll('[data-kpe-ratio]').forEach((b) => { const on = b.dataset.kpeRatio === key; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    const setWork = () => {
      work = turned(source, turns);
      imgEl.src = work.toDataURL('image/jpeg', 0.92);
      imgEl.width = work.width; imgEl.height = work.height;
      zoom = 1; layout(false);
    };

    const done = (value) => {
      window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey, true);
      root.remove();
      if (back && back.focus) try { back.focus(); } catch (_) { /* gone */ }
      resolve(value);
    };
    const save = () => {
      if (!work) return;
      const s = base * zoom, sw = F.w / s, sh = F.h / s;
      const outW = Math.round(Math.min(MAX_OUT, sw, MAX_OUT * ratioOf())), outH = Math.round(outW / ratioOf());
      const c = document.createElement('canvas'); c.width = outW; c.height = outH;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, outW, outH);
      g.imageSmoothingQuality = 'high';
      g.drawImage(work, -ox / s, -oy / s, sw, sh, 0, 0, outW, outH);
      try { localStorage.setItem(RATIO_KEY, key); } catch (_) { /* private mode */ }
      c.toBlob((blob) => {
        if (!blob) { done(null); return; }
        done({ file: new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }), ratio: key, width: outW, height: outH });
      }, 'image/jpeg', 0.9);
    };

    /* Glisser à un doigt, pincer à deux ; la molette zoome. */
    const pts = new Map(); let last = null, pinch = 0;
    stage.addEventListener('pointerdown', (e) => {
      if (!work) return;
      try { stage.setPointerCapture(e.pointerId); } catch (_) { return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      stage.classList.add('is-drag'); last = { x: e.clientX, y: e.clientY };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) setZoom(zoom * d / pinch);
        pinch = d; return;
      }
      ox += e.clientX - last.x; oy += e.clientY - last.y; last = { x: e.clientX, y: e.clientY };
      clamp(); draw();
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) stage.classList.remove('is-drag'); else last = [...pts.values()][0]; };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { if (!work) return; e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    range.addEventListener('input', () => setZoom(+range.value));

    root.addEventListener('click', (e) => {
      if (e.target === root || e.target.closest('[data-kpe-cancel]')) { done(null); return; }
      const r = e.target.closest('[data-kpe-ratio]');
      if (r) { key = r.dataset.kpeRatio; paintRatios(); frameEl.classList.remove('is-instant'); layout(true); return; }
      const z = e.target.closest('[data-kpe-zoom]');
      if (z) { setZoom(zoom * (+z.dataset.kpeZoom > 0 ? 1.15 : 1 / 1.15)); return; }
      if (e.target.closest('[data-kpe-rotate]')) { turns = (turns + 1) % 4; frameEl.classList.add('is-instant'); setWork(); return; }
      if (e.target.closest('[data-kpe-reset]')) { turns = 0; frameEl.classList.add('is-instant'); setWork(); return; }
      if (e.target.closest('[data-kpe-save]')) save();
    });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return; }
      if (e.key === 'Tab') {   // le focus reste dans l'éditeur
        const f = [...root.querySelectorAll('button:not([disabled]), input, [tabindex="0"]')];
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        return;
      }
      if (document.activeElement !== stage || !work) return;
      const step = e.shiftKey ? 40 : 10, mv = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (mv) { e.preventDefault(); ox += mv[0]; oy += mv[1]; clamp(); draw(); return; }
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom * 1.15); }
      if (e.key === '-') { e.preventDefault(); setZoom(zoom / 1.15); }
      if (e.key === 'Enter') { e.preventDefault(); save(); }
    };
    document.addEventListener('keydown', onKey, true);
    const onResize = () => { frameEl.classList.add('is-instant'); layout(true); };
    window.addEventListener('resize', onResize);

    paintRatios();
    q('.kpe-box').focus({ preventScroll: true });
    loadImage(src).then((img) => {
      if (!root.isConnected) return;
      source = img; imgEl.hidden = false; frameEl.hidden = false; saveBtn.disabled = false;
      setWork();
      requestAnimationFrame(() => frameEl.classList.remove('is-instant'));
    }).catch(() => {
      if (!root.isConnected) return;
      const m = document.createElement('div'); m.className = 'kpe-msg'; m.textContent = t.loadFail; stage.appendChild(m);
    });
  });
}
