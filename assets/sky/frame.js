/* Kiwi · the picture that shows a piece being worn: a photo, or one moment of a film (the window « Décrire »
 * of the online shop). The film lies out as a strip of its own pictures; the finger slides along it and the
 * large picture follows. The film stays on the shop's own device: today's window holds it, takes the picture
 * and sends it. Nothing is kept or sent from here. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm; if (!F) return; const N = 9, root = document.documentElement, { esc, mi } = F;

  /* while a film is open the window is the film's: its large picture, its strip, and one black button */
  const act = (e, a) => ({ k: 'act', el: e, t: a.tx(e) });
  F.add('.ws-film:not([hidden])', { w: 640, main: '[data-wp-film-take]', on: [
    ['.ws-piece', (e, a) => { const f = a.$('[data-wp-film]', e); requestAnimationFrame(() => strip(f)); return { k: 'own', el: f, cls: 'fm-lk wide', html: `<div class="big"><canvas></canvas></div><div class="st" role="slider" tabindex="0" aria-label="${esc(a.$('[data-wp-film-at]', f).getAttribute('aria-label'))}"><canvas></canvas><i></i></div><time>0:00</time>` }; }],
    ['.kiwi-modal-foot>[data-dismiss]', (e, a) => act(e.closest('.kiwi-modal').querySelector('[data-wp-film-cancel]'), a)],
    ['.kiwi-modal-foot>[data-wp-save]', (e, a) => act(e.closest('.kiwi-modal').querySelector('[data-wp-film-take]'), a)]] });
  F.add('.ws-piece', { w: 640, on: [['.ws-look', (e, a) => {
    const $ = (s) => a.$(s, e), lb = $('.ws-look-lb'), im = $('[data-wp-look-img] img'), say = a.tx($('[data-wp-look-msg]')), B = a.$$('[data-wp-look-pick],[data-wp-look-clear]', e).filter((b) => !b.hidden);
    return { k: 'own', el: e, cls: 'fm-lk wide', btns: B, html: `<h3>${esc(a.tx(lb, 'small'))}</h3><p>${esc(a.tx(a.$('small', lb)).replace(/^./, (c) => c.toUpperCase()))}</p><div class="in${im ? ' has' : ''}"><figure>${im ? `<img src="${esc(im.getAttribute('src'))}" alt="">` : mi('image')}</figure><div class="ac">${B.map((b, n) => `<button type="button" data-b="${n}"${b.disabled ? ' disabled' : ''}>${mi(b.dataset.wpLookPick === 'film' ? 'videocam' : b.dataset.wpLookPick ? 'image' : 'delete')}<span>${esc(a.tx(b))}</span></button>`).join('')}${say ? `<small role="status">${esc(say.replace(/\s·\s/g, ', '))}</small>` : ''}</div></div>` };
  }]] });

  /* a picture drawn to fill its place, whatever its shape */
  function fill(c, v, x, w, h) { const k = Math.max(w / v.videoWidth, h / v.videoHeight), sw = w / k, sh = h / k; c.save(); c.beginPath(); c.rect(x, 0, w, h); c.clip(); c.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, x, 0, w, h); c.restore(); }
  function strip(film) {
    const big = document.querySelector('.fm-lk .big canvas'); if (!big || big._on) return; big._on = true;
    const v = film.querySelector('video'), at = film.querySelector('[data-wp-film-at]'), bar = big.parentElement.nextElementSibling, st = bar.firstElementChild, knob = bar.lastElementChild, clock = bar.nextElementSibling, px = Math.min(2, devicePixelRatio || 1);
    let want = null; const alive = () => big.isConnected && !film.hidden, said = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const show = () => { if (!alive() || !v.videoWidth) return; if (!big.width || big.width === 300) { const k = Math.min(1, 1168 / v.videoWidth); big.width = v.videoWidth * k; big.height = v.videoHeight * k; big.classList.add('up'); } big.getContext('2d').drawImage(v, 0, 0, big.width, big.height); };
    const place = (q) => { bar.style.setProperty('--p', q); const s = q * (v.duration || 0); clock.textContent = said(s); bar.setAttribute('aria-valuetext', said(s)); bar.setAttribute('aria-valuemin', 0); bar.setAttribute('aria-valuemax', Math.round(v.duration || 0)); bar.setAttribute('aria-valuenow', Math.round(s)); };
    /* one picture is asked for at a time; of all those passed over, only the last is worth waiting for */
    const go = (q) => { q = Math.min(1, Math.max(0, q)); place(q); want = q; next(); }, next = () => { if (want === null || v.seeking || !alive()) return; const q = want; want = null; at.value = String(Math.round(q * +at.max)); at.dispatchEvent(new Event('input', { bubbles: true })); };
    v.addEventListener('seeked', () => { show(); next(); }); v.addEventListener('loadeddata', show); if (v.readyState > 1) show();
    const ready = () => { place(+at.value / +at.max || 0); thumbs(); }; if (v.readyState > 0) ready(); else v.addEventListener('loadedmetadata', ready, { once: true });
    const from = (e) => { const r = bar.getBoundingClientRect(), q = (e.clientX - r.left) / r.width; go(root.dir === 'rtl' ? 1 - q : q); };
    bar.addEventListener('pointerdown', (e) => { bar.setPointerCapture(e.pointerId); bar.classList.add('on'); from(e); }); bar.addEventListener('pointermove', (e) => { if (bar.hasPointerCapture(e.pointerId)) from(e); }); for (const t of ['pointerup', 'pointercancel']) bar.addEventListener(t, () => bar.classList.remove('on'));
    bar.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); go((+bar.style.getPropertyValue('--p') || 0) + d * (root.dir === 'rtl' && /Left|Right/.test(e.key) ? -1 : 1) / Math.max(10, +at.max)); });
    /* the strip: a second reading of the same film, so that the large picture is never disturbed */
    async function thumbs() {
      const t = document.createElement('video'); t.muted = true; t.playsInline = true; t.preload = 'auto'; t.src = v.src; const w = bar.clientWidth, h = bar.clientHeight; st.width = w * px; st.height = h * px; const c = st.getContext('2d'), one = st.width / N;
      try { await new Promise((ok, no) => { t.onloadeddata = ok; t.onerror = no; }); for (let i = 0; i < N && alive(); i++) { await new Promise((ok) => { t.onseeked = ok; t.currentTime = t.duration * (i + .5) / N; }); { const n = root.dir === 'rtl' ? N - 1 - i : i, x = Math.round(n * one); fill(c, t, x, Math.round((n + 1) * one) - x, st.height); } } } catch (_) { /* no strip: the bar still answers */ }
      t.removeAttribute('src'); t.load();
    }
  }
})();
