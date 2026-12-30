/* Kiwi · the windows of the floor plan, drawn for the living sky (form.js, form-kit.js).
 * Inert unless <html data-sky>. Each one is still opened, checked and saved by the shipped page. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const { esc } = F, root = document.documentElement;
  const W = {
    fr: { room: 'Nom de la salle', who: 'Son prénom', name: 'Donnez-lui un nom', tables: 'Tables', no: 'Supprimer', with: 'Échange avec', newRoom: 'Nouvelle salle', newRoomS: 'Vide pour commencer : ses tables s’ajoutent ensuite.', delRoom: 'Supprimer cette salle ?', delRoomS: '« {n} » et ses {c} tables quittent le plan. Vous pourrez annuler.', delRoomS0: '« {n} » quitte le plan. Vous pourrez annuler.', delRoomS1: '« {n} » et sa table quittent le plan. Vous pourrez annuler.', newOne: 'Ajouter une personne', newOneS: 'Elle rejoint l’équipe de salle, prête à recevoir ses tables.', clearS: 'Plus personne ne sera affecté à une table. Vous pourrez annuler.' },
    en: { room: 'Name of the room', who: 'First name', name: 'Give it a name', tables: 'Tables', no: 'Delete', with: 'Swaps with', newRoom: 'New room', newRoomS: 'Empty to begin with: its tables come next.', delRoom: 'Delete this room?', delRoomS: '“{n}” and its {c} tables leave the plan. You can undo this.', delRoomS0: '“{n}” leaves the plan. You can undo this.', delRoomS1: '“{n}” and its table leave the plan. You can undo this.', newOne: 'Add a person', newOneS: 'They join the floor team, ready to be given tables.', clearS: 'Nobody will be assigned to any table. You can undo this.' },
    ar: { room: 'اسم القاعة', who: 'الاسم الشخصي', name: 'أعطه اسماً', tables: 'الطاولات', no: 'حذف', with: 'يتبادل مع', newRoom: 'قاعة جديدة', newRoomS: 'فارغة في البداية، ثم تضاف طاولاتها.', delRoom: 'حذف هذه القاعة؟', delRoomS: 'ستغادر «{n}» وطاولاتها ({c}) المخطط. يمكنك التراجع.', delRoomS0: 'ستغادر «{n}» المخطط. يمكنك التراجع.', delRoomS1: 'ستغادر «{n}» وطاولتها المخطط. يمكنك التراجع.', newOne: 'إضافة شخص', newOneS: 'ينضم إلى فريق القاعة، جاهزاً لاستلام طاولاته.', clearS: 'لن يكون أحد مكلفاً بأي طاولة. يمكنك التراجع.' }
  }, w = (k) => (W[root.lang] || W.fr)[k], ask = (k) => ({ fr: W.fr[k], en: W.en[k], ar: W.ar[k] });
  /* choices the shipped page lights with a class */
  const among = (e, a, sel, label, shape) => ({ k: 'choice', el: e, label, shape, opts: a.$$(sel, e).map((b) => { const t = a.$('b', b), s = a.$('em', b); return { el: b, t: t ? a.tx(t) : a.tx(b), s: s ? a.tx(s) : '', on: b.classList.contains('active') }; }) });

  F.add('[data-pds-reset-confirm]', { w: 480 }); F.add('[data-pds-clear-confirm]', { w: 480, sub: () => w('clearS') });
  F.add('[data-pds-zone-del-confirm]', { w: 480, title: () => w('delRoom'), sub: (d) => { const m = /["“«]\s*(.+?)\s*["”»]\D*(\d+)/.exec(d.textContent) || []; return m[1] ? w('delRoomS' + (+m[2] < 2 ? +m[2] : '')).replace('{n}', m[1]).replace('{c}', m[2]) : ''; } });
  F.add('[data-pds-zone-name]', { w: 520, title: () => w('newRoom'), sub: () => w('newRoomS'), lead: '[data-pds-zone-name]', ask: ask('room') });
  F.add('[data-pds-new-server]', { w: 520, title: () => w('newOne'), sub: () => w('newOneS'), lead: '[data-pds-new-server]', ask: ask('who') });
  F.add('[data-pds-renum-ok]', { w: 560, on: [['.pds-strat-cards', (e, a) => among(e, a, 'button', '', 'cards')]] });
  F.add('.pds-export-opts', { w: 520, on: [['.pds-export-opts', (e, a) => K.go(a.$$('button', e).map((b) => ({ el: b, t: a.tx(a.$('b', b)), s: a.tx(a.$('em', b)), ic: a.mi(b.dataset.pdsExport === 'print' ? 'print' : 'image') })), { find: false })]] });
  /* the plans that were kept: the newest first, taken up again or thrown away */
  F.add('.pds-versions', { w: 600, on: [
    ['.pds-version-new', (e, a) => { const q = a.$('input', e); return { k: 'set', el: e, cols: 'minmax(0,1fr) auto', list: [{ k: 'field', el: q, type: 'text', label: w('name') }, { ...a.press(a.$('button', e)), k: 'act' }] }; }],
    ['.pds-version', (e, a) => ({ k: 'took', el: e, t: a.tx(a.$('b', e)), s: a.tx(a.$('em', e)).replace(/\s·\s/g, root.lang === 'ar' ? '، ' : ', '), btns: [K.btn(a.$('[data-pds-ver-apply]', e), a.tx(a.$('[data-pds-ver-apply]', e))), K.btn(a.$('[data-pds-ver-del]', e), '', a.mi('delete'), { a: w('no') })] })]] });
  /* who takes whose tables, and when */
  F.add('.pds-rot-cfg', { w: 640, main: '[data-pds-rot-apply]', on: [
    ['.pds-pillrow', (e, a) => among(e, a, 'button', a.tx(a.$('.kf-label', e.parentElement)), 'seg')],
    ['.pds-strat-cards', (e, a) => among(e, a, 'button', a.tx(a.$('.kf-label', e.parentElement)), 'cards')],
    ['.kf-group>.kf-label', () => null], ['.pds-pairs>.kf-label', (e, a) => ({ k: 'head', el: e, t: a.tx(e) })],
    ['.pds-pair-row', (e, a) => { const [x, y] = a.$$('select', e), one = (s, label) => ({ ...a.field(s), k: 'pick', label, v: s.selectedOptions[0] && s.value ? s.selectedOptions[0].textContent.trim() : '' }); return { k: 'set', el: e, cols: 'minmax(0,1fr) minmax(0,1fr) auto', list: [one(x, w('who')), one(y, w('with'))], btns: [K.btn(a.$('button', e), w('no'), a.mi('delete'))] }; }]] });

  /* ── a whole room made from a few answers ── */
  const put = (n, v) => { n.value = v; for (const q of ['input', 'change']) n.dispatchEvent(new Event(q, { bubbles: true })); };
  const step = (n, label) => { const go = (d) => ({ click() { put(n, String(Math.min(+n.max || 99, Math.max(+n.min || 0, (+n.value || 0) + d)))); } }); return { k: 'step', el: n, label, btns: [go(-1), go(1)] }; };
  /* a plan in small, in the colours of today's room: its tables are light, what is fixed keeps its own */
  const small = (svg) => { const S = svg && svg.querySelectorAll('rect,ellipse'); if (!S || !S.length) return ''; const C = window.KiwiFloorCore, own = String(C.color({ type: 'round4' })).toLowerCase(), hex = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : 'currentColor'), n = (e, k) => (+e.getAttribute(k) || 0).toFixed(1);
    return `<svg viewBox="${esc(svg.getAttribute('viewBox'))}" aria-hidden="true"><rect width="100%" height="100%" rx="46" fill="${hex(S[0].getAttribute('fill'))}" class="fl"/>${[...S].slice(1).map((e) => { const f = e.getAttribute('fill') || '', t = f.toLowerCase() === own, c = t ? 'class="tb"' : `fill="${hex(f)}"`; return e.localName === 'ellipse' ? `<ellipse cx="${n(e, 'cx')}" cy="${n(e, 'cy')}" rx="${n(e, 'rx')}" ry="${n(e, 'ry')}" ${c}/>` : `<rect x="${n(e, 'x')}" y="${n(e, 'y')}" width="${n(e, 'width')}" height="${n(e, 'height')}" rx="${t ? 16 : 12}" ${c}/>`; }).join('')}</svg>`; };
  F.kinds({ rooms: (x) => F.box(x, 'fm-pl wide', x.opts.map((q, n) => `<button type="button" data-n="${n}" aria-pressed="${q.on}"><i>${q.svg}</i><b>${esc(q.t)}</b>${q.s.map((t) => `<small>${esc(t)}</small>`).join('')}</button>`).join('')) });
  F.add('.pds-wiz,.pds-wiz-cards', { w: 720, main: '[data-wiz-go],[data-wiz-apply]', on: [
    ['.pds-wiz-q', () => null],
    ['.pds-wiz-opts', (e, a) => { const l = e.previousElementSibling, c = among(e, a, 'button', l ? a.tx(l) : ''); return { ...c, shape: c.opts.length === 4 && !e.querySelector('[data-wiz-extra]') ? 'seg' : 'chips' }; }],
    ['.pds-wiz-dims', (e, a) => { const l = a.tx(e.previousElementSibling), r = a.$('input[type=range]', e); if (r) return step(r, l); const I = a.$$('label', e), z = a.$('.pds-wiz-area', e); return [{ k: 'head', el: e.previousElementSibling, t: l }, { k: 'set', el: e, cols: 'repeat(2,minmax(0,1fr))', hint: z ? a.tx(z) : '', list: I.map((q) => ({ k: 'field', el: a.$('input', q), type: 'number', label: [...q.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), unit: 'm' })) }]; }],
    ['.pds-wiz-cards', (e, a) => ({ k: 'rooms', el: e, opts: a.$$('[data-wiz-pick]', e).map((b) => { const s = a.$('.pds-wiz-short', b), N = a.$('.pds-wiz-card-nums', b).innerHTML.split(/<br\s*\/?>/).map((h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' ').trim().replace(/\s·\s/g, root.lang === 'ar' ? '، ' : ', '); }); return { el: b, on: b.classList.contains('active'), t: a.tx(a.$('.pds-wiz-card-name', b)), s: [...N, s ? a.tx(s) : ''].filter(Boolean), svg: small(a.$('svg', b)) }; }) })]] });
})();
