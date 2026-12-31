/* Kiwi · the pieces a window is composed of, beyond a plain field (form.js). Inert unless <html data-sky>.
 *   go     a list of places to go to or of things to take, one line each, with a search once it is long
 *   line   a name and its figure, one under the other: a count, an advance, an hour, a rate
 *   step   a figure that is mostly one more or one less
 *   set    several fields that make one thing, and the buttons of that thing
 *   drop   where a file is dropped, or picked
 *   stats  what is known, in figures
 * Every press goes to the true button of today's window: x.btns, x.opts[n].el. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm; if (!F) return; const { esc, say: SY, ic, box, under, w } = F;
  const attr = (e) => ['inputmode', 'maxlength', 'placeholder', 'min', 'max', 'step', 'dir', 'lang'].filter((a) => e.getAttribute(a)).map((a) => ` ${a}="${esc(e.getAttribute(a))}"`).join('') + (e.type === 'number' && !e.hasAttribute('inputmode') ? ' inputmode="decimal"' : ''), say = (x) => (x.label ? `<span class="l">${esc(x.label)}</span>` : '');
  const small = (b, n) => `<button type="button" class="fm-ib${b.no ? ' no' : ''}" data-b="${n}" aria-label="${esc(b.t || '')}"${b.off ? ' disabled' : ''}>${b.ic || ''}</button>`;
  F.kinds({
    go: (x) => box(x, 'fm-go wide' + (x.grid ? ' grid' : '') + (x.cls ? ' ' + x.cls : ''), `${say(x)}${x.find ? `<label class="fm-find">${F.mi('search')}<input type="text" data-q autocomplete="off" placeholder="${esc(w('find'))}" aria-label="${esc(w('find'))}"></label>` : ''}<div class="fm-gl">${x.opts.map((q, n) => `<button type="button" data-n="${n}" class="${q.on ? 'on' : ''}${q.no ? ' no' : ''}"${q.off ? ' disabled' : ''}>${q.ic ? `<i>${q.ic}</i>` : ''}<span><b>${esc(q.t)}</b>${q.s ? `<small>${esc(q.s)}</small>` : ''}</span>${q.end ? `<em>${esc(q.end)}</em>` : ''}${q.on ? ic('tick', 'tk') : /* done at once: it leads nowhere */ q.now ? '' : ic('right', 'ar')}</button>`).join('')}</div>${under(x)}`),
    line: (x) => box(x, 'fm-ln wide' + (x.cls ? ' ' + x.cls : ''), `<label><span><b>${esc(x.label)}</b>${x.sub ? `<small${x.tone ? ` class="${x.tone}"` : ''}>${esc(x.sub)}</small>` : ''}</span><input data-i type="text" autocomplete="off"${attr(x.el)}${x.off ? ' disabled' : ''}>${x.unit ? `<em>${esc(x.unit)}</em>` : ''}</label>${under(x)}`),
    step: (x) => box(x, 'fm-st wide', `${say(x)}<div>${small({ t: w('less'), ic: ic('minus') }, 0)}<label><input data-i type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(x.label || x.say || '')}">${x.unit ? `<em>${esc(x.unit)}</em>` : ''}</label>${small({ t: w('more'), ic: ic('plus') }, 1)}</div>${under(x)}`),
    set: (x) => { const B = (x.btns || []).map((b, n) => small(b.as || {}, n)), p = x.pre || 0, /* on a phone, a button then two fields: the second field goes under the first */ lo = p && !x.cp && x.list.length > 1, cp = x.cp || (lo ? `42px minmax(0,1fr)${B.length > p ? ' auto' : ''}` : ''), /* no button at the end: no column kept for it */ cut = (c) => (p + x.list.length + (B.length > p ? 1 : 0) < c.match(/[^\s(]+(\([^)]*\))?/g).length ? c.replace(/ auto$/, '') : c); return box(x, 'fm-set wide' + (lo ? ' lo' : '') + (x.cls ? ' ' + x.cls : ''), `${say(x)}<div class="in"${x.cols ? ` style="--c:${cut(x.cols)}${cp ? `;--cp:${cut(cp)}` : ''}"` : ''}>${B.slice(0, p).join('')}${x.list.map((q) => F.draw(q)).join('')}${B.length > p ? `<span class="bt">${B.slice(p).join('')}</span>` : ''}</div>${under(x)}`); },
    /* the button that takes it away sits in its corner: whatever ends the first row leaves it the room */
    card: (x) => { let r = 0, e = -1; x.list.forEach((q, n) => { if (e < 0) { r += q.span || 6; if (r >= 6) e = n; } }); return box(x, `fm-card wide${(x.btns || []).length ? ' wb' : ''}${(x.btns || []).length > 2 ? ' b3' : ''}${x.cls ? ' ' + x.cls : ''}`, `${say(x)}<div class="in">${x.list.map((q, n) => `<div class="s${q.span || 6}${n === e ? ' a' : ''}">${F.draw(q)}</div>`).join('')}</div>${(x.btns || []).length ? `<span class="bt">${x.btns.map((b, n) => small(b.as || {}, n)).join('')}</span>` : ''}${under(x)}`); },
    took: (x) => box(x, `fm-tk wide${/* two buttons with words need a line of their own on a phone */ x.btns.filter((b) => !b.as.a).length > 1 ? ' m' : ''}`, `${say(x)}<div><span><b>${esc(x.t)}</b>${x.s ? `<small>${SY(x.s)}</small>` : ''}</span>${x.btns.map((b, n) => `<button type="button" data-b="${n}"${b.as.a ? ` class="o" aria-label="${esc(b.as.a)}"` : ''}${b.as.off ? ' disabled' : ''}>${b.as.ic || ''}${esc(b.as.t)}</button>`).join('')}</div>${under(x)}`),
    /* words one has added, each with what takes it away */
    tags: (x) => box(x, 'fm-tg wide', `${say(x)}<div>${x.tags.map((t, n) => `<span>${esc(t)}<button type="button" data-b="${n}" aria-label="${esc(x.btns[n].as.t)} ${esc(t)}">${F.mi('close')}</button></span>`).join('')}</div>${under(x)}`),
    /* pictures in their order: the first one is the cover */
    shots: (x) => { let b = 0; return box(x, 'fm-sh wide', `${say(x)}<div data-dz>${x.pics.map((p) => `<figure><img src="${esc(p.src)}" alt="">${p.t ? `<figcaption>${esc(p.t)}</figcaption>` : ''}<span>${p.btns.map((q) => small(q.as, b++)).join('')}</span></figure>`).join('')}${x.add ? `<button type="button" class="add" data-b="${b}">${F.mi('add_photo_alternate')}<b>${esc(x.add.as.t)}</b></button>` : ''}</div>${under(x)}`); },
    bill: (x) => box(x, 'fm-bl wide' + (x.cls ? ' ' + x.cls : ''), `<h3><span>${esc(x.t)}</span>${x.end ? `<em>${SY(x.end)}</em>` : ''}</h3>${x.rows.length ? `<ul>${x.rows.map((q) => `<li><span>${esc(q.t)}${q.s ? `<small>${esc(q.s)}</small>` : ''}</span><em>${SY(q.end)}</em></li>`).join('')}</ul>` : ''}${x.note ? `<p>${esc(x.note)}</p>` : ''}`),
    sum: (x) => box(x, 'fm-sum wide', `<b>${SY(x.v)}</b><small>${esc(x.t)}</small>`),
    /* how much of it, out of how much */
    bars: (x) => box(x, 'fm-bars wide', x.rows.map((r) => `<div><p><b>${esc(r.t)}</b>${r.s ? `<small>${esc(r.s)}</small>` : ''}<em>${esc(r.v)}</em></p><i><i style="width:${Math.max(0, Math.min(100, r.p)).toFixed(1)}%"></i></i></div>`).join('')),
    curve: (x) => box(x, 'fm-cv wide', `<div aria-hidden="true">${x.L.map((v) => `<i style="height:${Math.max(2, v).toFixed(1)}%"></i>`).join('')}</div><p><span>${esc(x.a)}</span><span>${esc(x.b)}</span></p>`),
    drop: (x) => box(x, `fm-dz wide${x.slim ? ' slim' : ''}`, `<div class="z" data-dz><i>${x.ic || F.mi('upload')}</i><b>${esc(x.t)}</b>${x.s ? `<small>${esc(x.s)}</small>` : ''}${(x.btns || []).length ? `<p>${x.btns.map((b, n) => `<button type="button" data-b="${n}" class="${n ? '' : 'k'}">${b.as.ic || ''}<span>${esc(b.as.t)}</span></button>`).join('')}</p>` : ''}</div>`),
    stats: (x) => box(x, 'fm-ss wide', x.rows.map(([a, b, c]) => { const m = /^(.*\d)\s?(\D{1,8})$/.exec(b); return `<div><dt>${esc(a)}</dt><dd>${m && !/[\d,.]$/.test(m[2]) ? `${esc(m[1])}<small>${esc(m[2])}</small>` : esc(b)}</dd>${c ? `<p>${esc(c)}</p>` : ''}</div>`; }).join(''), 'dl')
  });
  /* what a recipe says most often */
  F.kit = {
    /* the figure a line holds, read with the name and the unit that stand beside it */
    line: (a, el, label, more) => ({ k: 'line', el, label, off: el.disabled, ...more }),
    btn: (el, t, ic, more) => Object.assign(el, { as: { t, ic, ...more } }),
    go: (L, more) => ({ k: 'go', find: L.length > 12, opts: L, ...more }),
    face: (n) => esc(n.trim().split(/\s+/).filter((q) => /^\p{L}/u.test(q)).slice(0, 2).map((q) => q[0]).join('').toUpperCase())
  };
  /* a file that is dropped here is dropped on today's zone */
  const zone = (e) => e.target.closest && e.target.closest('.fm [data-dz]');
  addEventListener('dragover', (e) => { const z = zone(e); if (z) { e.preventDefault(); z.classList.add('over'); } }); addEventListener('dragleave', (e) => { const z = zone(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
  addEventListener('drop', (e) => { const z = zone(e), s = z && F.source(z); if (!z) return; e.preventDefault(); z.classList.remove('over'); if (!s) return; /* today's zone takes it, or else the field that waits for a file */ const own = s.matches('[type=file]'), f = own ? s : s.querySelector('[type=file]'), D = e.dataTransfer; if (!own && !s.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: D }))) return; if (f && f.isConnected && !f.files.length && D.files.length) { f.files = D.files; f.dispatchEvent(new Event('change', { bubbles: true })); } });
})();
