/* ═════════════════════════════════════════════════════════════════════════════
 * Kiwi · la photo (ou la vidéo) de la fiche produit du tableau de bord
 * ---------------------------------------------------------------------------
 * Sorti de assets/pages-pro-boutique.js le 14 déc. 2026 (le fichier était à sa
 * taille plafond, tools/file-size-ratchet-test.mjs) pour accueillir :
 *
 * ⚠⚠ PHOTO_RULE · JUSQU'À 5 PHOTOS PAR PRODUIT, LA 1re VA À LA CAISSE
 *    (fondateur, 14 déc. 2026, pour Kiwi Commerce ; règle complète dans
 *    functions/api/_rules-photos.js, gardée par tools/product-photos-test.mjs).
 *    Avec la boutique en ligne allumée (features.commerce, la même clé que
 *    functions/api/shop/_lib.js › commerceEnabled), la fiche gagne une section
 *    « Photos de la boutique en ligne », à la Shopify : la photo principale en
 *    grand, les suivantes en vignettes, glisser pour changer l'ordre, et un
 *    éditeur (assets/pages-pro/photo-editor.js) pour choisir le format et ce
 *    qui se voit. La photo principale va dans `photo` : c'est la seule que
 *    voient la caisse et l'inventaire. Les 4 suivantes vont dans `extraPhotos`,
 *    que seul le site montre. « Caisse, on ne change rien » (fondateur) : le
 *    bloc « À la caisse » remplace toujours la photo principale, comme avant.
 *    Sans boutique en ligne, une seule photo, et `extraPhotos` n'est jamais
 *    envoyé : celles déjà posées restent.
 *
 * Le reste est le comportement d'avant, tel quel :
 *   · une vidéo OU des photos, jamais les deux ;
 *   · l'envoi passe par KiwiOrderPro.uploadMedia (R2) et on ne garde que
 *     l'adresse : le catalogue vit dans localStorage ; stockage éteint, la
 *     fiche le dit ;
 *   · l'aide dit où la photo se voit, lu dans le code et non promis ; la vidéo
 *     n'est offerte qu'avec Order Pro, ou pour retirer celle qui est là.
 *
 * Contrats DOM gardés pour assets/retail-icon-picker.js (la photo de la
 * caisse) : [data-bqx-photo-input] reçoit le fichier (il remplace la photo
 * principale), [data-bqx-media-del] ou [data-bqx-gal-del="0"] la retire,
 * [data-bqx-photo-box] img la montre, [data-bqx-photo-msg] porte les messages.
 * ═════════════════════════════════════════════════════════════════════════════ */

const COPY = {
  fr: {
    addPhoto: 'Ajouter une photo', addVideo: 'Ajouter une vidéo',
    newPhoto: 'Changer de photo', newVideo: 'Changer de vidéo', removeMedia: 'Retirer',
    whereTillPhone: 'La photo s’affiche dans l’inventaire, sur la caisse et sur le téléphone de vos clients.',
    whereTill: 'La photo s’affiche dans l’inventaire et sur la caisse.',
    wherePhone: 'La photo s’affiche dans l’inventaire et sur le téléphone de vos clients.',
    whereInv: 'La photo s’affiche dans l’inventaire.',
    videoNote: 'Une vidéo remplace la photo et ne se voit que sur le téléphone de vos clients.',
    videoHere: 'Cette vidéo ne se voit que sur le téléphone de vos clients, avec Order Pro.',
    mediaOff: 'Le stockage des photos n’est pas encore activé sur votre compte.',
    sending: 'Envoi…', sendFail: 'Envoi impossible, réessayez.',
    shopHint: 'La photo principale de la boutique en ligne. Elle s’affiche aussi dans l’inventaire et sur la caisse.',
    spTitle: 'Photos de la boutique en ligne', spSub: 'Jusqu’à 5 photos. La première est la photo principale, celle aussi de la caisse. Glissez une photo pour changer l’ordre.',
    spMain: 'Principale', spAdd: 'Ajouter', spAddMore: 'Ajouter des photos', spDrop: 'Glissez vos photos ici', spDropOr: 'ou choisissez-les sur l’appareil · JPG, PNG, WebP',
    spEdit: 'Recadrer', spFirst: 'Mettre en principale', spDel: 'Retirer', spPhoto: 'Photo {n} sur {of}', spMove: 'Flèches gauche et droite pour déplacer, Entrée pour recadrer',
    spFull: '5 photos au plus : les suivantes n’ont pas été ajoutées.', spEdited: 'Photo recadrée.', spSaving: 'Enregistrement de la photo…',
  },
  en: {
    addPhoto: 'Add a photo', addVideo: 'Add a video',
    newPhoto: 'Change photo', newVideo: 'Change video', removeMedia: 'Remove',
    whereTillPhone: 'The photo shows in the inventory, on the till and on your customers’ phones.',
    whereTill: 'The photo shows in the inventory and on the till.',
    wherePhone: 'The photo shows in the inventory and on your customers’ phones.',
    whereInv: 'The photo shows in the inventory.',
    videoNote: 'A video replaces the photo and only shows on your customers’ phones.',
    videoHere: 'This video only shows on your customers’ phones, with Order Pro.',
    mediaOff: 'Photo storage isn’t switched on for your account yet.',
    sending: 'Uploading…', sendFail: 'Upload failed, try again.',
    shopHint: 'The main photo of the online shop. It also shows in the inventory and on the till.',
    spTitle: 'Online shop photos', spSub: 'Up to 5 photos. The first one is the main photo, also the till’s. Drag a photo to change the order.',
    spMain: 'Main', spAdd: 'Add', spAddMore: 'Add photos', spDrop: 'Drop your photos here', spDropOr: 'or choose them on the device · JPG, PNG, WebP',
    spEdit: 'Crop', spFirst: 'Make it the main photo', spDel: 'Remove', spPhoto: 'Photo {n} of {of}', spMove: 'Left and right arrows to move, Enter to crop',
    spFull: '5 photos at most: the extra ones weren’t added.', spEdited: 'Photo cropped.', spSaving: 'Saving the photo…',
  },
  ar: {
    addPhoto: 'إضافة صورة', addVideo: 'إضافة فيديو',
    newPhoto: 'تغيير الصورة', newVideo: 'تغيير الفيديو', removeMedia: 'إزالة',
    whereTillPhone: 'تظهر الصورة في المخزون وعلى الصندوق وعلى هواتف زبائنك.',
    whereTill: 'تظهر الصورة في المخزون وعلى الصندوق.',
    wherePhone: 'تظهر الصورة في المخزون وعلى هواتف زبائنك.',
    whereInv: 'تظهر الصورة في المخزون.',
    videoNote: 'يحلّ الفيديو محلّ الصورة ولا يظهر إلا على هواتف زبائنك.',
    videoHere: 'لا يظهر هذا الفيديو إلا على هواتف زبائنك، مع Order Pro.',
    mediaOff: 'تخزين الصور غير مفعّل في حسابك بعد.',
    sending: 'جارٍ الإرسال…', sendFail: 'تعذّر الإرسال، أعد المحاولة.',
    shopHint: 'الصورة الرئيسية للمتجر الإلكتروني. تظهر أيضاً في المخزون وعلى الصندوق.',
    spTitle: 'صور المتجر الإلكتروني', spSub: 'حتى 5 صور. الأولى هي الصورة الرئيسية، وهي أيضاً صورة الصندوق. اسحب صورة لتغيير الترتيب.',
    spMain: 'رئيسية', spAdd: 'إضافة', spAddMore: 'إضافة صور', spDrop: 'اسحب صورك إلى هنا', spDropOr: 'أو اخترها من الجهاز · JPG وPNG وWebP',
    spEdit: 'قصّ', spFirst: 'اجعلها الرئيسية', spDel: 'إزالة', spPhoto: 'الصورة {n} من {of}', spMove: 'السهمان يميناً ويساراً للنقل، و«إدخال» للقصّ',
    spFull: '5 صور كحدّ أقصى: لم تُضف الصور الزائدة.', spEdited: 'تم قصّ الصورة.', spSaving: 'جارٍ حفظ الصورة…',
  },
};
export const copyKeys = (lang) => Object.keys(COPY[lang] || {});

/* Material Symbols (Outlined 400), copied byte for byte from assets/icons/material/
   (add_photo_alternate, videocam, delete, close, add, edit, star). */
const ICON = {
  photo: 'M480-480ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h320v80H200v560h560v-320h80v320q0 33-23.5 56.5T760-120H200Zm40-160h480L570-480 450-320l-90-120-120 160Zm440-320v-80h-80v-80h80v-80h80v80h80v80h-80v80h-80Z',
  video: 'M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h480q33 0 56.5 23.5T720-720v180l160-160v440L720-420v180q0 33-23.5 56.5T640-160H160Zm0-80h480v-480H160v480Zm0 0v-480 480Z',
  del: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
  close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
  add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
  edit: 'M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z',
  star: 'm354-287 126-76 126 77-33-144 111-96-146-13-58-136-58 135-146 13 111 97-33 143ZM233-120l65-281L80-590l288-25 112-265 112 265 288 25-218 189 65 281-247-149-247 149Zm247-350Z',
};
const icon = (k, n = 18) => `<svg viewBox="0 -960 960 960" width="${n}" height="${n}" fill="currentColor" aria-hidden="true" focusable="false"><path d="${ICON[k]}"/></svg>`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));
const MAX = 5;   // ⚠ PHOTO_RULE : la principale + 4 (functions/api/_rules-photos.js › MAX_PHOTOS)
const clean = (list) => list.map((u) => String(u || '').trim()).filter((u, i, a) => u && a.indexOf(u) === i).slice(0, MAX);

/* La boutique en ligne est-elle allumée ? Comparaison stricte, comme Order Pro :
   clé absente, backend injoignable, réponse vide → NON, et la fiche garde une photo. */
export function shopOn() {
  try { return !!(window.KiwiConfig && window.KiwiConfig.features && window.KiwiConfig.features.commerce === true); }
  catch (_) { return false; }
}

function css() {
  if (document.getElementById('bqx-sp-css')) return;
  const st = document.createElement('style');
  st.id = 'bqx-sp-css';
  st.textContent = `
    .bqx-pf-shop { padding-bottom: 16px; }
    .bqx-sp-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
    .bqx-pf-sec.bqx-pf-shop > .bqx-sp-head h4 { margin: 0; font: 600 14.5px var(--sans); letter-spacing: -0.01em; color: var(--ink); }
    .bqx-sp-n { font: 500 12px var(--sans); color: var(--n-500); font-variant-numeric: tabular-nums; }
    .bqx-sp-sub { margin: 4px 0 12px; font-size: 12px; line-height: 1.45; color: var(--n-500); }
    .bqx-sp-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: 10px; }
    .bqx-sp-tile { position: relative; aspect-ratio: 1; min-width: 0; overflow: hidden; border-radius: 12px; background: color-mix(in srgb, var(--paper) 70%, #fff); box-shadow: inset 0 0 0 1px var(--n-200); cursor: grab; touch-action: none; outline: 0; transition: transform 160ms, box-shadow 160ms, opacity 160ms; }
    html[data-theme="dark"] .bqx-sp-tile, body[data-vexel-mode="dark"] .bqx-sp-tile { background: #1a211d; }
    .bqx-sp-tile:first-child { grid-column: span 2; grid-row: span 2; }
    .bqx-sp-tile img { display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none; user-select: none; -webkit-user-drag: none; }
    .bqx-sp-tile:focus-visible { box-shadow: inset 0 0 0 1px var(--n-200), 0 0 0 3px color-mix(in srgb, var(--atlas) 45%, transparent); }
    .bqx-sp-tile.is-lifted { z-index: 2; cursor: grabbing; transform: scale(1.03); box-shadow: 0 14px 30px -12px rgba(10,15,13,.45), inset 0 0 0 2px var(--atlas); }
    .bqx-sp-tag { position: absolute; inset-inline-start: 8px; top: 8px; padding: 3px 8px; border-radius: 999px; background: var(--atlas); color: var(--paper); font: 600 11px/1.3 var(--sans); pointer-events: none; }
    .bqx-sp-acts { position: absolute; inset-inline-end: 6px; top: 6px; display: flex; gap: 4px; opacity: 0; transition: opacity 140ms; }
    .bqx-sp-tile:hover .bqx-sp-acts, .bqx-sp-tile:focus-within .bqx-sp-acts { opacity: 1; }
    @media (any-pointer: coarse) { .bqx-sp-acts { opacity: 1; } }
    .bqx-sp-act { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 9px; background: rgba(255,255,255,.94); color: #0A0F0D; box-shadow: 0 1px 4px rgba(10,15,13,.22); cursor: pointer; }
    .bqx-sp-act:hover { color: var(--atlas); }
    .bqx-sp-act.is-del:hover { color: var(--danger, #cb5238); }
    .bqx-sp-act:focus-visible { outline: 2px solid var(--atlas); outline-offset: 1px; }
    .bqx-sp-add { display: grid; place-items: center; align-content: center; gap: 4px; aspect-ratio: 1; min-width: 0; padding: 6px; border: 1.5px dashed var(--n-300, var(--n-200)); border-radius: 12px; background: transparent; color: var(--n-600); font: 500 12px var(--sans); cursor: pointer; transition: border-color 140ms, color 140ms, background 140ms; }
    .bqx-sp-add:hover, .bqx-pf-shop.is-over .bqx-sp-add { border-color: var(--atlas); color: var(--atlas); background: color-mix(in srgb, var(--atlas) 6%, transparent); }
    .bqx-sp-add:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; }
    .bqx-sp-empty { display: grid; justify-items: center; gap: 6px; padding: 26px 16px; border: 1.5px dashed var(--n-300, var(--n-200)); border-radius: 14px; text-align: center; color: var(--n-600); transition: border-color 140ms, background 140ms; }
    .bqx-pf-shop.is-over .bqx-sp-empty { border-color: var(--atlas); background: color-mix(in srgb, var(--atlas) 6%, transparent); }
    .bqx-sp-empty b { font: 600 13.5px var(--sans); color: var(--ink); }
    .bqx-sp-empty small { font-size: 11.5px; color: var(--n-500); }
    .bqx-sp-empty .bqx-pf-btn { margin-top: 6px; }
    .bqx-sp-msg { margin: 8px 2px 0; font-size: 12px; font-weight: 600; color: var(--n-700); }
    .bqx-sp-msg:empty { display: none; }
    .bqx-pf-shop.is-busy .bqx-sp-grid { opacity: .6; pointer-events: none; }
    @media (max-width: 560px) { .bqx-sp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .bqx-sp-tile:first-child { grid-row: span 2; } }
  `;
  document.head.appendChild(st);
}

/* Monte la photo/vidéo sur la fiche `b`. `o` : { lang, orderPro(), tillReads(),
   onPaint(), editor() → import de photo-editor.js } ; rend { paint(), preview(), has(), value() } pour la fiche, qui
   appelle paint() une fois la référence gardée (onPaint relit preview()). */
export function mountMedia(b, p, o) {
  const t = COPY[o.lang] || COPY.fr;
  const q = (sel) => b.querySelector(sel);
  const acts = q('[data-bqx-photo-acts]'), hint = q('[data-bqx-photo-hint]'), msg = q('[data-bqx-photo-msg]');
  const photoInput = q('[data-bqx-photo-input]'), videoInput = q('[data-bqx-video-input]');
  const sec = q('[data-bqx-shop-photos]');
  const gallery = shopOn() && !!sec;
  const st = { photo: (p && p.photo) || '', video: (p && p.video) || '', more: (p && Array.isArray(p.extraPhotos)) ? p.extraPhotos.slice(0, MAX - 1) : [] };
  const orig = {};   // photo recadrée → sa photo d'origine : on recadre toujours depuis l'original (cette fiche ouverte)
  const list = () => clean([st.photo].concat(st.more));
  const setList = (l) => { l = clean(l); st.photo = l[0] || ''; st.more = l.slice(1); };
  const say = (text) => { msg.textContent = text; const m = sec && sec.querySelector('.bqx-sp-msg'); if (m) m.textContent = text; };

  /* ── la section « Photos de la boutique en ligne » ─────────────────────── */
  const shopInput = document.createElement('input');
  shopInput.type = 'file'; shopInput.accept = 'image/*'; shopInput.multiple = true; shopInput.hidden = true;
  const tiles = () => {
    const l = list();
    if (!l.length) {
      return `<div class="bqx-sp-empty"><b>${esc(t.spDrop)}</b><small>${esc(t.spDropOr)}</small>
        <button class="bqx-pf-btn" type="button" data-bqx-sp-add>${icon('photo')}<span>${esc(t.spAddMore)}</span></button></div>`;
    }
    return `<div class="bqx-sp-grid" role="list">${l.map((u, i) => `
      <div class="bqx-sp-tile" role="listitem" tabindex="0" data-bqx-sp-tile="${i}" aria-label="${esc(fill(t.spPhoto, { n: i + 1, of: l.length }) + (i ? '' : ' · ' + t.spMain))}" aria-describedby="bqx-sp-move">
        <img src="${esc(u)}" alt="" loading="lazy" decoding="async" draggable="false" />
        ${i ? '' : `<span class="bqx-sp-tag">${esc(t.spMain)}</span>`}
        <div class="bqx-sp-acts">
          <button class="bqx-sp-act" type="button" data-bqx-sp-edit="${i}" title="${esc(t.spEdit)}" aria-label="${esc(t.spEdit)}">${icon('edit', 16)}</button>
          ${i ? `<button class="bqx-sp-act" type="button" data-bqx-gal-first="${i}" title="${esc(t.spFirst)}" aria-label="${esc(t.spFirst)}">${icon('star', 16)}</button>` : ''}
          <button class="bqx-sp-act is-del" type="button" data-bqx-gal-del="${i}" title="${esc(t.spDel)}" aria-label="${esc(t.spDel)}">${icon('close', 16)}</button>
        </div>
      </div>`).join('')}
      ${l.length < MAX ? `<button class="bqx-sp-add" type="button" data-bqx-sp-add aria-label="${esc(t.spAddMore)}">${icon('add', 22)}<span>${esc(t.spAdd)}</span></button>` : ''}
    </div>`;
  };
  const paintShop = (focusSel) => {
    if (!gallery) return;
    const m = sec.querySelector('.bqx-sp-msg'), kept = m ? m.textContent : '';
    sec.innerHTML = `<div class="bqx-sp-head"><h4>${esc(t.spTitle)}</h4><span class="bqx-sp-n">${list().length} / ${MAX}</span></div>
      <p class="bqx-sp-sub">${esc(t.spSub)}</p>${tiles()}
      <span id="bqx-sp-move" hidden>${esc(t.spMove)}</span><p class="bqx-sp-msg" role="status">${esc(kept)}</p>`;
    sec.appendChild(shopInput);
    if (focusSel) { const f = sec.querySelector(focusSel); if (f) f.focus(); }
  };
  if (gallery) { css(); sec.hidden = false; }

  /* A video picker only where a video shows (Order Pro), or to take one out. */
  const actionsHtml = () => {
    const has = st.photo || st.video;
    const videoOk = o.orderPro() || !!st.video;
    if (gallery && !st.video) {   // les photos se gèrent dans la section ; ici, la vidéo seule
      return videoOk ? `<button class="bqx-pf-btn" type="button" data-bqx-pick="video">${icon('video')}<span>${esc(t.addVideo)}</span></button>` : '';
    }
    return `
      <button class="bqx-pf-btn" type="button" data-bqx-pick="photo">${icon('photo')}<span>${esc(st.photo ? t.newPhoto : t.addPhoto)}</span></button>
      ${videoOk ? `<button class="bqx-pf-btn" type="button" data-bqx-pick="video">${icon('video')}<span>${esc(st.video ? t.newVideo : t.addVideo)}</span></button>` : ''}
      ${has ? `<button class="bqx-pf-btn is-del" type="button" data-bqx-media-del>${icon('del')}<span>${esc(t.removeMedia)}</span></button>` : ''}`;
  };
  const hintText = () => {
    if (st.video) return t.videoHere;
    if (gallery) return t.shopHint;
    const till = o.tillReads(), phone = o.orderPro();
    const where = till && phone ? t.whereTillPhone : till ? t.whereTill : phone ? t.wherePhone : t.whereInv;
    return phone ? `${where} ${t.videoNote}` : where;
  };
  const paint = (focusSel) => { acts.innerHTML = actionsHtml(); hint.textContent = hintText(); paintShop(focusSel); o.onPaint(); };

  const busy = (on) => { acts.querySelectorAll('button').forEach((x) => { x.disabled = on; }); if (sec) sec.classList.toggle('is-busy', on); };
  const send = async (file) => {
    const up = window.KiwiOrderPro;
    if (!up || !up.uploadMedia) { say(t.mediaOff); return null; }
    say(t.sending); busy(true);
    const res = await up.uploadMedia(file);
    if (!b.isConnected) return null;
    busy(false);
    /* KiwiOrderPro.uploadError porte les chiffres (« 12 Mo, maximum 8 »). */
    if (!res || !res.ok) { say(up.uploadError ? up.uploadError(res) : t.sendFail); return null; }
    say('');
    return res.url;
  };
  /* `how` : 'cover' remplace la principale (le bloc « À la caisse », la fiche à
     une photo), 'add' prend la première place libre (la section du site). */
  const upload = async (file, kind, how) => {
    if (!file) return false;
    const url = await send(file);
    if (!url) { paint(); return false; }
    if (kind === 'video') { st.video = url; st.photo = ''; st.more = []; }
    else if (how === 'add') { setList(list().concat(url)); st.video = ''; }
    else { st.photo = url; st.video = ''; if (gallery) setList([url].concat(st.more)); }
    paint();
    return true;
  };
  const addFiles = async (files) => {
    files = files.filter((f) => /^image\//.test(f.type || 'image/'));
    const room = MAX - list().length;
    for (const f of files.slice(0, Math.max(0, room))) if (!await upload(f, 'photo', 'add')) return;
    if (files.length > room && b.isConnected) say(t.spFull);
  };
  const move = (from, to) => {
    const l = list();
    if (to < 0 || to >= l.length || from === to) return;
    const [u] = l.splice(from, 1); l.splice(to, 0, u);
    setList(l);
  };
  const editAt = async (i) => {
    const url = list()[i];
    if (!url) return;
    let mod = null;
    try { mod = await o.editor(); } catch (_) { say(t.sendFail); return; }   // la fiche le charge, pour que tools/bump-stamp.js voie son estampille
    const out = await mod.editPhoto({ src: orig[url] || url, lang: o.lang });
    if (!out || !b.isConnected) return;
    say(t.spSaving);
    const next = await send(out.file);
    if (!next) { paint(); return; }
    orig[next] = orig[url] || url;
    const l = list(); l[i] = next; setList(l);
    say(t.spEdited);
    paint(`[data-bqx-sp-tile="${i}"]`);
  };

  acts.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-bqx-pick]');
    if (pick) { (pick.dataset.bqxPick === 'video' ? videoInput : photoInput).click(); return; }
    if (e.target.closest('[data-bqx-media-del]')) { st.photo = ''; st.video = ''; st.more = []; say(''); paint(); }
  });
  photoInput.addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; upload(f, 'photo', 'cover'); });
  videoInput.addEventListener('change', (e) => { upload(e.target.files && e.target.files[0], 'video'); e.target.value = ''; });

  if (gallery) {
    shopInput.addEventListener('change', () => { const files = Array.from(shopInput.files || []); shopInput.value = ''; addFiles(files); });
    sec.addEventListener('click', (e) => {
      if (e.target.closest('[data-bqx-sp-add]')) { shopInput.click(); return; }
      const ed = e.target.closest('[data-bqx-sp-edit]');
      if (ed) { editAt(+ed.dataset.bqxSpEdit); return; }
      const del = e.target.closest('[data-bqx-gal-del]'), first = e.target.closest('[data-bqx-gal-first]');
      if (del) { const l = list(); l.splice(+del.dataset.bqxGalDel, 1); setList(l); say(''); paint('[data-bqx-sp-tile="0"], [data-bqx-sp-add]'); return; }
      if (first) { move(+first.dataset.bqxGalFirst, 0); say(''); paint('[data-bqx-sp-tile="0"]'); }
    });
    sec.addEventListener('keydown', (e) => {
      const tile = e.target.closest('[data-bqx-sp-tile]');
      if (!tile || e.target !== tile) return;
      const i = +tile.dataset.bqxSpTile, rtl = getComputedStyle(sec).direction === 'rtl';
      const d = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
      if (d) { e.preventDefault(); move(i, i + d); paint(`[data-bqx-sp-tile="${Math.max(0, Math.min(list().length - 1, i + d))}"]`); return; }
      if (e.key === 'Enter') { e.preventDefault(); editAt(i); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const l = list(); l.splice(i, 1); setList(l); paint('[data-bqx-sp-tile="0"], [data-bqx-sp-add]'); }
    });
    /* Glisser une vignette sur une autre pour changer l'ordre (souris ou doigt). */
    let drag = null;
    sec.addEventListener('pointerdown', (e) => {
      const tile = e.target.closest('[data-bqx-sp-tile]');
      if (!tile || e.target.closest('button') || e.button > 0) return;
      drag = { i: +tile.dataset.bqxSpTile, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
    });
    sec.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        try { sec.setPointerCapture(e.pointerId); } catch (_) { drag = null; return; }
        drag.on = true;
        const el = sec.querySelector(`[data-bqx-sp-tile="${drag.i}"]`); if (el) el.classList.add('is-lifted');
      }
      const over = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.matches && n.matches('[data-bqx-sp-tile]') && sec.contains(n));
      const to = over ? +over.dataset.bqxSpTile : -1;
      if (to < 0 || to === drag.i) return;
      move(drag.i, to); drag.i = to; paintShop(); o.onPaint();
      const el = sec.querySelector(`[data-bqx-sp-tile="${to}"]`); if (el) el.classList.add('is-lifted');
    });
    const drop = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const was = drag; drag = null;
      if (was.on) { paint(`[data-bqx-sp-tile="${was.i}"]`); }
    };
    sec.addEventListener('pointerup', drop); sec.addEventListener('pointercancel', drop);
    /* Des fichiers déposés depuis l'ordinateur. */
    sec.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); sec.classList.add('is-over'); } });
    sec.addEventListener('dragleave', (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('is-over'); });
    sec.addEventListener('drop', (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); sec.classList.remove('is-over'); addFiles(Array.from(e.dataTransfer.files)); });
  }

  return {
    paint,   // la fiche l'appelle une fois `_bqxMedia` posé : la carte lit preview()
    preview: () => (st.video ? `<video src="${esc(st.video)}" muted playsinline preload="metadata"></video>`
      : st.photo ? `<img src="${esc(st.photo)}" alt="" />` : ''),
    has: () => !!(st.photo || st.video),
    /* Ce que la fiche enregistre. ⚠ PHOTO_RULE : `extraPhotos` n'est envoyé
       qu'avec la boutique en ligne ; `undefined` laisse en place celles qui
       existent déjà (updateProduct ne touche que les clés fournies). */
    value: () => ({ photo: st.photo, video: st.video, extraPhotos: gallery ? st.more.slice(0, MAX - 1) : undefined }),
  };
}
