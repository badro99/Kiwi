/* Tableau de bord › Cuisine, pour un vrai restaurant : la file réelle, en
 * lecture seule. Avant, nav-kds construisait à chaque ouverture une cuisine de
 * démonstration (Couscous royal, un bon Glovo) que voyait aussi un vrai patron.
 *   · lit GET /api/order/queue?role=kitchen : la vue cuisine, qui ne « pointe »
 *     pas la caisse (seul le comptoir allume la présence qui autorise les
 *     commandes par téléphone, functions/api/order/queue.js) ;
 *   · trois colonnes : à accepter (au comptoir), en cuisine, prêtes ;
 *   · l'âge de chaque bon est compté sur l'horloge du serveur ;
 *   · relu toutes les 15 secondes tant que la page est ouverte et visible ;
 *   · rien ne s'écrit d'ici : accepter, envoyer, servir restent à la caisse
 *     et à l'écran cuisine.
 * La démo garde son tableau (restaurant-stations.js). Chargé par
 * pages/dashboard-loader.js après le chargement de la page. */
(function () {
  'use strict';
  if (window.__kiwiKitchenLive) return;
  window.__kiwiKitchenLive = true;
  const T = {
    fr: { title: 'Cuisine en direct', sub: 'Lecture seule · la cuisine et la caisse gardent la main', pending: 'À accepter', cooking: 'En cuisine', ready: 'Prêtes', empty: 'Rien ici', none: 'Aucune commande en cours.', table: 'Table {t}', takeaway: 'À emporter', delivery: 'Livraison', updated: 'Lu à {time}', failed: 'Impossible de lire la file. Nouvel essai dans 15 secondes.', stale: 'Lu à {time} · la dernière lecture a échoué, ces bons peuvent avoir changé. Nouvel essai dans 15 secondes.', close: 'Fermer', min: '{n} min', now: 'à l’instant', pendingNote: 'Une commande QR ou en ligne attend la caisse.' },
    en: { title: 'Kitchen live', sub: 'Read only · the kitchen and the till stay in charge', pending: 'To accept', cooking: 'In the kitchen', ready: 'Ready', empty: 'Nothing here', none: 'No order in progress.', table: 'Table {t}', takeaway: 'Takeaway', delivery: 'Delivery', updated: 'Read at {time}', failed: 'Could not read the queue. Trying again in 15 seconds.', stale: 'Read at {time} · the last read failed, these tickets may have changed. Trying again in 15 seconds.', close: 'Close', min: '{n} min', now: 'just now', pendingNote: 'A QR or online order is waiting for the till.' },
    ar: { title: 'المطبخ مباشرة', sub: 'للقراءة فقط · المطبخ والصندوق يتحكمان', pending: 'للقبول', cooking: 'في المطبخ', ready: 'جاهزة', empty: 'لا شيء هنا', none: 'لا توجد طلبات جارية.', table: 'الطاولة {t}', takeaway: 'للأخذ', delivery: 'توصيل', updated: 'قُرئ على {time}', failed: 'تعذرت قراءة الطلبات. محاولة جديدة بعد 15 ثانية.', stale: 'قُرئ على {time} · فشلت آخر قراءة، وقد تكون هذه الطلبات تغيّرت. محاولة جديدة بعد 15 ثانية.', close: 'إغلاق', min: '{n} د', now: 'الآن', pendingNote: 'طلب QR أو عبر الإنترنت ينتظر الصندوق.' },
  };
  const lang = () => { try { const l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  const S = () => T[lang()];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const real = () => { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } };
  const slug = () => { try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; } };

  /* pure: the board for one /api/order/queue body */
  function columns(body) {
    const out = { pending: [], cooking: [], ready: [] };
    const now = Number(body && body.now) || Date.now();
    for (const o of (body && Array.isArray(body.orders) ? body.orders : [])) {
      const col = o.status === 'pending' ? 'pending' : o.status === 'accepted' ? 'cooking' : o.status === 'ready' ? 'ready' : '';
      if (!col) continue;
      const lines = (Array.isArray(o.lines) ? o.lines : []).map((l) => ({ q: Number(l && (l.qty != null ? l.qty : l.q)) || 1, name: String((l && (l.name || l.n)) || ''), note: String((l && l.note) || '') })).filter((l) => l.name);
      out[col].push({ id: o.id, number: o.number || '', mode: o.mode || '', table: o.table || '', channel: o.channel || 'kiwi', age: Math.max(0, Math.round((now - Number(o.created_ts || now)) / 60000)), lines });
    }
    for (const k of Object.keys(out)) out[k].sort((a, b) => b.age - a.age);
    return out;
  }
  function where(o, s) {
    if (o.mode === 'table' && o.table) return fill(s.table, { t: o.table });
    if (o.mode === 'delivery' || /glovo|yassir|delivery/i.test(o.channel)) return s.delivery;
    return s.takeaway;
  }
  function ticket(o, s) {
    const age = o.age < 1 ? s.now : fill(s.min, { n: o.age });
    const late = o.age >= 20 ? ' late' : o.age >= 10 ? ' warm' : '';
    return `<article class="kl-ticket${late}"><header><b>${esc(where(o, s))}</b><span>${o.number ? '#' + esc(o.number) + ' · ' : ''}${esc(age)}</span></header>`
      + `<ul>${o.lines.map((l) => `<li><span class="q">${esc(l.q)}</span><span class="n">${esc(l.name)}${l.note ? `<em>${esc(l.note)}</em>` : ''}</span></li>`).join('')}</ul></article>`;
  }
  function boardHtml(cols, s) {
    const col = (k) => `<section class="kl-col" data-kl-col="${k}"><h4>${esc(s[k])} <span>${cols[k].length}</span></h4>`
      + (cols[k].length ? cols[k].map((o) => ticket(o, s)).join('') : `<p class="kl-empty">${esc(s.empty)}</p>`)
      + (k === 'pending' && cols[k].length ? `<p class="kl-note">${esc(s.pendingNote)}</p>` : '') + '</section>';
    return `<div class="kl-cols">${col('pending')}${col('cooking')}${col('ready')}</div>`;
  }
  function css() {
    if (document.getElementById('kl-css')) return;
    const st = document.createElement('style'); st.id = 'kl-css';
    st.textContent = '.kl-top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;color:var(--n-500);font-size:12px}'
      + '.kl-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}'
      + '.kl-col{background:var(--paper-soft);border:1px solid var(--n-200);border-radius:16px;padding:12px;min-height:120px}'
      + '.kl-col h4{display:flex;justify-content:space-between;margin:2px 4px 10px;font:600 11px/1.2 var(--mono);letter-spacing:.09em;text-transform:uppercase;color:var(--n-500)}.kl-col h4 span{color:var(--ink)}'
      + '.kl-ticket{background:var(--surface);border:1px solid var(--n-200);border-radius:12px;padding:10px 12px;margin-bottom:8px}'
      + '.kl-ticket header{display:flex;justify-content:space-between;gap:8px;font-size:13px}.kl-ticket header span{color:var(--n-500);font:500 12px/1.4 var(--mono)}'
      + '.kl-ticket.warm header span{color:var(--warning)}.kl-ticket.late{border-color:color-mix(in srgb,var(--danger) 40%,transparent)}.kl-ticket.late header span{color:var(--danger)}'
      + '.kl-ticket ul{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px;font-size:13px}.kl-ticket li{display:grid;grid-template-columns:24px 1fr;gap:6px}'
      + '.kl-ticket .q{font-weight:600}.kl-ticket em{display:block;font-style:normal;color:var(--n-500);font-size:12px}'
      + '.kl-empty,.kl-note{margin:8px 4px;color:var(--n-500);font-size:12px}.kl-msg{padding:28px;text-align:center;color:var(--n-500)}'
      + '@media(max-width:820px){.kl-cols{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }

  /* Rating 22 (kitchen#A0) : la lecture a une échéance ; une réponse qui ne vient jamais ne
     fige plus le tableau, le tour suivant part quand même. */
  const DEADLINE = 12000;
  async function read() {
    const m = slug();
    if (!m) return null;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), DEADLINE) : 0;
    try {
      const r = await fetch('/api/order/queue?role=kitchen&merchant=' + encodeURIComponent(m), Object.assign({ credentials: 'same-origin', cache: 'no-store' }, ctl ? { signal: ctl.signal } : {}));
      return r.ok ? await r.json() : null;
    } catch (_) { return null; } finally { if (timer) clearTimeout(timer); }
  }
  /* L'heure de lecture, dans le fuseau du magasin quand le tableau de bord le connaît. */
  function clockNow() {
    try { const R = window.KiwiDayReport, c = R.civilParts(Date.now(), R.timezone(slug())); return c.hour + ':' + c.minute; }
    catch (_) { return new Date().toLocaleTimeString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  }
  function open() {
    const s = S();
    css();
    const K = window.Kiwi;
    const page = (K.fullpage || K.drawer)({ title: s.title, subtitle: s.sub, body: `<div class="kl-top"><span data-kl-time></span></div><div data-kl-board><p class="kl-msg">…</p></div>`, foot: `<button class="kb ghost" data-kl-close>${esc(s.close)}</button>` });
    const el = page && page.el;
    if (!el) return page;
    el.addEventListener('click', (e) => { if (e.target.closest('[data-kl-close]') && page.close) page.close(); });
    let timer = 0, lastTime = '';
    const tick = async () => {
      if (!el.isConnected) { clearTimeout(timer); return; }
      if (!document.hidden) {
        const body = await read();
        const board = el.querySelector('[data-kl-board]'), time = el.querySelector('[data-kl-time]');
        if (!board) return;
        /* Rating 22 (kitchen#A1) : un échec garde les derniers bons lus, marqués « peuvent avoir
           changé » ; le message d'échec seul ne s'affiche que si rien n'a jamais été lu. */
        if (!body || !body.ok) {
          if (lastTime) { if (time) { time.textContent = fill(s.stale, { time: lastTime }); time.setAttribute('data-kl-stale', ''); } }
          else board.innerHTML = `<p class="kl-msg">${esc(s.failed)}</p>`;
        } else {
          const cols = columns(body);
          const html = cols.pending.length + cols.cooking.length + cols.ready.length ? boardHtml(cols, s) : `<p class="kl-msg">${esc(s.none)}</p>`;
          if (board.innerHTML !== html) board.innerHTML = html;   /* ne repeint que ce qui a changé */
          lastTime = clockNow();
          if (time) { time.textContent = fill(s.updated, { time: lastTime }); time.removeAttribute('data-kl-stale'); }
        }
      }
      timer = setTimeout(tick, 15000);
    };
    tick();
    return page;
  }

  /* Un vrai restaurant ouvre la vraie file ; la démo garde son tableau.
   * restaurant-stations.js › nav-kds demande d'abord ceci : nav-kds est
   * réassigné à la volée (pages-pro.js › LAZY_SECTIONS) et enveloppé par
   * d'autres pages, un emballage posé d'ici serait écrasé ou bouclerait. */
  /* Lu, jamais créé : window.Kiwi appartient à interactive.js (tools/ownership-test.mjs). */
  const K = window.Kiwi;
  if (K && K.handlers) K.handlers['kds-live'] = () => (real() ? open() : null);   /* sans magasin connu, la page dit qu'elle ne peut pas lire : jamais la démo */
  window.KiwiKitchenLive = Object.freeze({ columns, open });
})();
