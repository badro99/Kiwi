/* Boutique en ligne · « Suivi des colis » : les colis Ozon Express de la
 * boutique, au tableau de bord.
 *
 * La même lecture que la page Livraisons de la caisse (GET /api/ozon/parcels,
 * assets/pos-boutique/ozon.js › ozonBoard) : où en sont les colis, l'argent
 * qu'Ozon doit encore, et les colis en route avec leur numéro et le message de
 * suivi à envoyer au client. Le patron n'a plus besoin d'aller à la caisse.
 *
 *   · Les colis enregistrés s'affichent d'abord, puis Ozon est relu
 *     (`refresh=1` : au plus toutes les cinq minutes côté serveur).
 *   · Santos : Rabat et Casablanca expédient ensemble, leurs colis se lisent
 *     ensemble. Un colis ne compte jamais deux fois (son numéro est unique).
 *   · Seule la carte se repeint, jamais toute la page, et jamais sous la souris.
 *   · Sans compte Ozon et sans colis, rien ne s'affiche.
 *
 * Chargé par boutique-web-orders.js, qui pose slot() et lineSlot() et garde
 * les gestes (le registre paresseux exige que le morceau principal les nomme). */
(() => {
  'use strict';
  const L = (fr, en, ar) => { const l = window.KiwiI18n?.getLang?.(); return l === 'en' ? en : l === 'ar' ? ar : fr; };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n, d) => window.KiwiNumber?.format(n, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) ?? String(n);
  const amount = (cents) => { const c = Math.round(Number(cents) || 0); return num(c / 100, c % 100 ? 2 : 0); };
  const mad = (cents) => amount(cents) + ' MAD';
  const MONTH = 30 * 86400000;
  const FEW = 4;

  /* Material Symbols, Outlined 400 (assets/icons/material/). */
  const P = {
    copy: 'M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z',
    chat: 'M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z',
  };
  const ic = (k) => `<svg class="wp-i" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${P[k]}"/></svg>`;

  /* Les quatre étapes d'un colis ; un retour, un refus ou une annulation
     arrête la barre là où le colis en était (mêmes règles que la caisse). */
  const REACHED = { pending: 1, in_transit: 2, delivered: 3, paid: 4, returned: 2, refused: 2, cancelled: 1 };
  const steps = () => [L('Créé', 'Created', 'أُنشئ'), L('En route', 'On the way', 'في الطريق'), L('Livré', 'Delivered', 'سُلّم'), L('Payé', 'Paid', 'مدفوع')];
  const WORD = {
    pending: () => L('À ramasser', 'To pick up', 'للاستلام'),
    in_transit: () => L('En route', 'On the way', 'في الطريق'),
    delivered: () => L('Livré, Ozon doit encore payer', 'Delivered, Ozon still has to pay', 'سُلّم، أوزون لم يدفع بعد'),
    paid: () => L('Payé par Ozon', 'Paid by Ozon', 'مدفوع من أوزون'),
    returned: () => L('Retourné', 'Returned', 'مُرجع'),
    refused: () => L('Refusé par le client', 'Refused by the customer', 'رفضه الزبون'),
    cancelled: () => L('Annulé', 'Cancelled', 'ملغى'),
  };
  const word = (s) => (WORD[s] || WORD.in_transit)();
  const day = (ts) => {
    if (!ts) return '';
    const l = window.KiwiI18n?.getLang?.();
    try { return new Date(ts).toLocaleDateString(l === 'ar' ? 'ar-MA-u-nu-latn' : l === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short' }); } catch (_) { return ''; }
  };

  /* Un numéro marocain au format international, pour wa.me : 06… → 2126… */
  function waNumber(phone) {
    let n = String(phone || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
    if (/^0[5-7]\d{8}$/.test(n)) n = '212' + n.slice(1);
    return /^212[5-7]\d{8}$/.test(n) ? n : '';
  }
  function waLink(p) {
    const n = waNumber(p.phone);
    if (!n || (p.status !== 'pending' && p.status !== 'in_transit')) return '';
    const first = String(p.receiver || '').trim().split(/\s+/)[0] || '';
    const msg = L('Bonjour {name}, votre commande est partie avec Ozon Express. Numéro de suivi : {code}. Le livreur vous appellera avant de passer.',
      'Hello {name}, your order has shipped with Ozon Express. Tracking number: {code}. The courier will call you before coming.',
      'مرحبا {name}، انطلق طلبك مع أوزون إكسبريس. رقم التتبع: {code}. سيتصل بك عامل التوصيل قبل المرور.')
      .replace('{name}', () => first).replace('{code}', () => p.tracking).replace(/\s+([,،])/, '$1');
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg);
  }

  /* ── Les chiffres, séparés du dessin (tools/web-parcels-test.mjs) ── */
  function summary(parcels, now) {
    const seen = new Set();
    const list = (parcels || []).filter((p) => {
      const t = p && String(p.tracking || '');
      if (!t || t.startsWith('pending:') || seen.has(t)) return false;
      seen.add(t); return true;
    });
    const total = (l) => l.reduce((n, p) => n + (Number(p.priceCents) || 0), 0);
    const net = (p) => Math.max(0, (Number(p.priceCents) || 0) - (Number(p.fees && p.fees.deliveredCents) || 0));
    const of = (s) => list.filter((p) => p.status === s);
    const recent = (p) => (p.paidTs || p.statusTs || 0) >= now - MONTH;
    const stage = (l) => ({ n: l.length, cents: total(l) });
    const delivered = of('delivered');
    const owed = delivered.reduce((n, p) => n + net(p), 0);
    return {
      list, count: list.length,
      pending: stage(of('pending')), transit: stage(of('in_transit')), delivered: stage(delivered), paid: stage(of('paid').filter(recent)),
      owedCents: owed, feeCents: total(delivered) - owed,
      back: list.filter((p) => (p.status === 'returned' || p.status === 'refused') && (p.statusTs || 0) >= now - MONTH).length,
      moving: list.filter((p) => p.status === 'pending' || p.status === 'in_transit').sort((a, b) => (b.createdTs || 0) - (a.createdTs || 0)),
    };
  }

  /* ── La lecture ── */
  const state = { parcels: [], connected: false, loaded: false, error: false, partial: false, all: false, seq: 0, key: '' };
  /* Une autre boutique : les colis de la précédente ne restent jamais à l'écran. */
  function scope(stores) {
    const asked = [...new Set((stores || []).filter(Boolean))], key = asked.join('|');
    if (key !== state.key) { state.seq++; Object.assign(state, { parcels: [], connected: false, loaded: false, error: false, partial: false, all: false, key }); }
    return asked;
  }
  async function load(stores, how) {
    const asked = scope(stores), seq = ++state.seq;
    const q = how === 'force' ? '&force=1' : how === 'refresh' ? '&refresh=1' : '';
    const got = await Promise.all(asked.map(async (m) => {
      try {
        const r = await fetch('/api/ozon/parcels?merchant=' + encodeURIComponent(m) + q, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
        /* Démonstration, ou boutique que cette session n'a pas le droit de
           lire : ce n'est pas une panne, il n'y a rien à dire. */
        if (r.status === 401 || r.status === 403 || r.status === 404) return { none: true };
        const j = r.ok ? await r.json() : null;
        return j && Array.isArray(j.parcels) ? j : null;
      } catch (_) { return null; }
    }));
    if (seq !== state.seq) return;
    const told = got.filter((j) => !j || !j.none), read = told.filter(Boolean);
    state.loaded = true;
    /* Une lecture ratée garde ce qui est déjà à l'écran, et le dit. */
    if (!read.length) { state.error = told.length > 0; return; }
    state.error = false;
    state.partial = read.length < told.length;
    state.connected = read.some((j) => j.connected);
    state.parcels = read.flatMap((j) => j.parcels);
  }

  /* ── Le dessin ── */
  function css() {
    if (document.getElementById('wp-css')) return;
    const style = document.createElement('style');
    style.id = 'wp-css';
    style.textContent = `
.wp-i{width:18px;height:18px;flex:none}
[data-wp-slot]:empty,[data-wp-line]:empty{display:none}
.wp-top{display:flex;flex-wrap:wrap;gap:12px 28px;align-items:flex-start;justify-content:space-between}
.wp-top>div:first-child{flex:1 1 260px;min-width:0}
.wp-owe{display:grid;gap:2px;text-align:end}
.wp-owe span{font-size:13px;color:var(--n-500,#667)}
.wp-owe b{font-size:26px;line-height:1.1;font-weight:600;letter-spacing:-.02em;color:var(--atlas,#0B6E4F);font-variant-numeric:tabular-nums}
.wp-owe b .u{font-size:14px;font-weight:500;letter-spacing:0}
.wp-owe small{font-size:12px;color:var(--n-500,#667)}
.wp-road{list-style:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:20px 0 0;padding:0}
.wp-road li{position:relative;display:grid;align-content:start;justify-items:center;gap:1px;text-align:center;font-variant-numeric:tabular-nums}
.wp-road li::before{content:"";width:14px;height:14px;margin-bottom:8px;border-radius:50%;background:var(--n-200,#ddd);box-shadow:0 0 0 4px var(--surface,#fff);position:relative;z-index:1}
.wp-road li.has::before{background:var(--atlas,#0B6E4F)}
.wp-road li+li::after{content:"";position:absolute;top:6px;inset-inline-end:50%;width:100%;height:2px;background:var(--n-200,#ddd)}
.wp-road b{font-size:24px;line-height:1.15;font-weight:600;letter-spacing:-.02em}
.wp-road span{font-size:13px;font-weight:500}
.wp-road small{min-height:18px;font-size:12.5px;color:var(--n-500,#667)}
.wp-rows{list-style:none;margin:18px 0 0;padding:0}
.wp-rows li{display:grid;grid-template-columns:minmax(120px,1.1fr) minmax(150px,auto) minmax(210px,1.5fr) minmax(84px,auto) auto;gap:8px 20px;align-items:center;padding:13px 0;border-top:1px solid var(--n-200,rgba(10,15,13,.1));font-size:14px}
.wp-who{min-width:0}.wp-who b{display:block;font-weight:600;overflow-wrap:anywhere}
.wp-who small{font-size:12.5px;color:var(--n-500,#667)}
.kpg .wp-code{display:inline-flex;align-items:center;gap:6px;justify-self:start;min-height:36px;padding:0 10px;border:0;border-radius:10px;background:color-mix(in srgb,var(--ink,#0A0F0D) 5%,transparent);color:inherit;font:inherit;font-family:var(--mono-code,'JetBrains Mono',monospace);font-size:12.5px;cursor:pointer}
.kpg .wp-code:hover{background:color-mix(in srgb,var(--ink,#0A0F0D) 9%,transparent)}
.wp-code .wp-i{width:15px;height:15px;opacity:.6}
.wp-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;font-size:11.5px;color:var(--n-500,#667)}
.wp-steps span{display:grid;gap:5px;min-width:0}
.wp-steps span::before{content:"";height:4px;border-radius:4px;background:var(--n-200,#ddd)}
.wp-steps .on::before{background:var(--atlas,#0B6E4F)}
.wp-steps .now{color:var(--ink,#0A0F0D);font-weight:600}
.wp-steps .stop{color:var(--danger,#C94A3A);font-weight:600}
.wp-steps .stop::before{background:var(--danger,#C94A3A)}
.wp-sum{font-weight:600;text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
.kpg a.wp-wa{display:inline-flex;align-items:center;gap:6px;min-height:36px;white-space:nowrap;text-decoration:none}
.wp-more{margin-top:6px}
.kpg .wp-note{margin:14px 0 0}
.wp-line{display:grid;grid-template-columns:auto minmax(200px,340px) auto;gap:8px 18px;align-items:center;justify-content:start;padding-top:12px;border-top:1px dashed var(--line,rgba(10,15,13,.14))}
.wp-line>div:first-child{display:grid;gap:4px;justify-items:start;font-size:13px}
@media(max-width:1180px){.wp-rows li{grid-template-columns:minmax(0,1fr) auto;}.wp-rows .wp-who{order:1}.wp-rows .wp-sum{order:2}.wp-rows .wp-steps{order:3;grid-column:1/-1}.wp-rows .wp-code{order:4}.wp-rows .wp-wa{order:5;justify-self:end}}
@media(max-width:640px){.wp-owe{text-align:start}.wp-road b{font-size:21px}.wp-road span{font-size:12px}.wp-road small{font-size:11.5px}.wp-line{grid-template-columns:minmax(0,1fr)}.wp-line .wp-wa{justify-self:start}.kpg .wp-code,.kpg a.wp-wa{min-height:44px}}
`;
    document.head.appendChild(style);
  }

  function stepsHtml(p) {
    const at = REACHED[p.status] || 2;
    const stop = p.status === 'returned' || p.status === 'refused' || p.status === 'cancelled';
    const label = word(p.status);
    return `<div class="wp-steps" role="img" aria-label="${esc(label)}">${steps().map((s, i) => {
      if (stop && i === at) return `<span class="stop">${esc(label)}</span>`;
      return `<span class="${i < at ? 'on' : ''}${!stop && i === at - 1 ? ' now' : ''}">${esc(s)}</span>`;
    }).join('')}</div>`;
  }
  const code = (p) => `<button type="button" class="wp-code" data-action="wo-trk-copy" data-arg="${esc(p.tracking)}" title="${esc(L('Copier le numéro', 'Copy the number', 'نسخ الرقم'))}"><bdi dir="ltr">${esc(p.tracking)}</bdi>${ic('copy')}</button>`;
  const wa = (p) => { const u = waLink(p); return u ? `<a class="kb ghost sm wp-wa" target="_blank" rel="noopener" href="${esc(u)}" aria-label="${esc(L('Envoyer le suivi à', 'Send tracking to', 'إرسال التتبع إلى') + ' ' + p.receiver)}">${ic('chat')}${esc(L('Envoyer le suivi', 'Send tracking', 'إرسال التتبع'))}</a>` : ''; };

  function row(p) {
    const at = day(p.statusTs || p.createdTs);
    return `<li><div class="wp-who"><b>${esc(p.receiver)}</b><small>${esc([p.city, at].filter(Boolean).join(' · '))}</small></div>
      ${code(p)}${stepsHtml(p)}<div class="wp-sum">${esc(mad(p.priceCents))}</div>${wa(p) || '<span class="wp-wa"></span>'}</li>`;
  }

  function cardHtml() {
    const title = `<h3 id="wp-t">${esc(L('Suivi des colis', 'Parcel tracking', 'تتبع الطرود'))}</h3>`;
    const s = summary(state.parcels, Date.now());
    if (state.error && !s.count) {
      return `<section class="kpg-card" aria-labelledby="wp-t">${title}<p class="ws-sub">${esc(L('Les colis ne se chargent pas pour l’instant. Touchez Actualiser pour réessayer.', 'Parcels are not loading right now. Tap Refresh to try again.', 'تعذّر تحميل الطرود حاليًا. اضغط على تحديث لإعادة المحاولة.'))}</p></section>`;
    }
    if (!s.count) {
      return state.connected ? `<section class="kpg-card" aria-labelledby="wp-t">${title}<p class="ws-sub">${esc(L('Aucun colis pour l’instant. Le premier apparaît ici dès qu’une commande part avec Ozon Express.', 'No parcels yet. The first one shows here as soon as an order leaves with Ozon Express.', 'لا توجد طرود بعد. يظهر أولها هنا عندما ينطلق طلب مع أوزون إكسبريس.'))}</p></section>` : '';
    }
    const road = [
      [L('À ramasser', 'To pick up', 'للاستلام'), s.pending], [L('En route', 'On the way', 'في الطريق'), s.transit],
      [L('Livrés', 'Delivered', 'مُسلّمة'), s.delivered], [L('Payés, 30 jours', 'Paid, 30 days', 'مدفوعة، 30 يومًا'), s.paid],
    ].map(([label, x]) => `<li class="${x.n ? 'has' : ''}"><b>${esc(num(x.n))}</b><span>${esc(label)}</span><small>${x.n ? esc(mad(x.cents)) : ''}</small></li>`).join('');
    const shown = state.all ? s.moving : s.moving.slice(0, FEW);
    const rest = s.moving.length - FEW;
    const owe = s.delivered.n
      ? `<div class="wp-owe"><span>${esc(L('Ozon vous doit', 'Ozon owes you', 'لك عند أوزون'))}</span><b>${esc(amount(s.owedCents))} <span class="u">MAD</span></b>${s.feeCents ? `<small>${esc(L('après', 'after', 'بعد خصم') + ' ' + mad(s.feeCents) + ' ' + L('de frais de livraison', 'of delivery fees', 'رسوم التوصيل'))}</small>` : ''}</div>` : '';
    const notes = [
      s.back ? num(s.back) + ' ' + L('colis retournés ou refusés sur 30 jours. Le retour s’enregistre à la caisse, dans Livraisons.', 'parcels returned or refused in 30 days. Returns are recorded at the till, in Deliveries.', 'طرود مُرجعة أو مرفوضة خلال 30 يومًا. يُسجَّل الإرجاع في الصندوق، ضمن التوصيلات.') : '',
      state.error ? L('Le suivi n’a pas pu être relu. Voici les derniers colis connus.', 'Tracking could not be read again. These are the last known parcels.', 'تعذّرت إعادة قراءة التتبع. هذه آخر الطرود المعروفة.') : '',
      state.partial ? L('Une de vos boutiques ne répond pas : ces totaux ne sont pas complets.', 'One of your shops is not answering: these totals are not complete.', 'أحد متاجرك لا يستجيب: هذه المجاميع غير كاملة.') : '',
    ].filter(Boolean).map((t) => `<p class="ws-sub wp-note">${esc(t)}</p>`).join('');
    return `<section class="kpg-card" aria-labelledby="wp-t"><div class="wp-top"><div>${title}<p class="ws-sub">${esc(L('Vos colis Ozon Express, du site et du magasin.', 'Your Ozon Express parcels, from the site and the shop.', 'طرودك مع أوزون إكسبريس، من الموقع ومن المحل.'))}</p></div>${owe}</div>
      <ol class="wp-road">${road}</ol>
      ${shown.length ? `<ul class="wp-rows">${shown.map(row).join('')}</ul>` : ''}
      ${rest > 0 ? `<button type="button" class="kb ghost sm wp-more" data-action="wo-trk-all" aria-expanded="${state.all}">${esc(state.all ? L('Réduire la liste', 'Show fewer', 'عرض أقل') : L('Voir tous les colis en cours', 'See all parcels in progress', 'عرض كل الطرود الجارية') + ' (' + num(s.moving.length) + ')')}</button>` : ''}
      ${notes}</section>`;
  }
  /* Sous une commande confirmée : son colis à elle. */
  function lineHtml(saleId) {
    const p = saleId && state.parcels.find((x) => x.saleId === saleId);
    if (!p) return '';
    return `<div class="wp-line"><div><span>${esc([word(p.status), day(p.statusTs || p.createdTs)].filter(Boolean).join(' · '))}</span>${code(p)}</div>${stepsHtml(p)}${wa(p)}</div>`;
  }

  const slot = () => { css(); return `<div data-wp-slot>${cardHtml()}</div>`; };
  const lineSlot = (o) => (o && o.saleId ? `<div data-wp-line="${esc(o.saleId)}">${lineHtml(o.saleId)}</div>` : '');

  /* Repeint sur place ce qui a changé. Jamais sous la souris ni sous le
     clavier : on réessaie un peu plus tard. */
  const drawn = new WeakMap();
  let later = 0;
  const mouse = () => { try { return window.matchMedia('(hover:hover)').matches; } catch (_) { return false; } };
  function paint(now) {
    clearTimeout(later);
    let wait = false;
    const put = (el, html) => {
      if ((drawn.get(el) ?? el.innerHTML) === html) return;
      if (!now && el.childElementCount && (el.contains(document.activeElement) || (mouse() && el.matches(':hover')))) { wait = true; return; }
      el.innerHTML = html;
      drawn.set(el, html);
    };
    document.querySelectorAll('[data-wp-slot]').forEach((el) => put(el, cardHtml()));
    document.querySelectorAll('[data-wp-line]').forEach((el) => put(el, lineHtml(el.dataset.wpLine)));
    if (wait) later = setTimeout(paint, 2500);
  }
  function toggleAll() {
    state.all = !state.all;
    paint(true);
    document.querySelector('[data-wp-slot] .wp-more')?.focus();
  }

  window.KiwiWebParcels = { load, scope, slot, lineSlot, paint, toggleAll, summary, waLink, state };
})();
