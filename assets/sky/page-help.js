/* Kiwi · the help centre, under the living sky. Inert unless <html data-sky>.
 *
 * What one comes here for: an answer, now; and what became of a question already asked. The guides are the ones
 * Kiwi keeps for this trade (/api/support/articles, read by help-centre.js and kept by the browser); each opens
 * where it is, step by step, leads to the page it speaks of, and one that did not help leads to a question.
 * In the sample the same guides are read from sample-help.json (tools/build-help-sample.mjs). */
(function () {
  'use strict';
  const L = window.KiwiSkyLive, S = window.KiwiSkyDrawing; if (!L || !S) return; const { $, $$, T } = L.api || {}, root = document.documentElement, trial = root.classList.contains('kiwi-local-demo'), esc = S.esc;
  const W = {
    fr: { mine: 'Vos demandes', ok: 'Merci.', did: 'Ce guide vous a aidé ?', yes: 'Oui', no: 'Non', sorry: 'Dites-nous ce qui bloque, on s’en occupe.', ask: 'Créer une demande', go: 'Ouvrir {n}', nil: 'Aucun guide pour « {q} »', nilS: 'Posez-nous la question, avec vos mots.', put: 'Poser cette question', off: 'Les guides ne répondent pas', offS: 'Vérifiez la connexion, puis réessayez.', again: 'Réessayer', by: 'par {c}', mail: 'e-mail', today: 'Aujourd’hui', yday: 'Hier', T: { caisse: 'Caisse', materiel: 'Matériel', equipe: 'Équipe', stock: 'Stock', restaurant: 'Salle et cuisine', pressing: 'Pressing', reservations: 'Réservations', autre: 'Autres' } },
    en: { mine: 'Your requests', ok: 'Thank you.', did: 'Did this guide help?', yes: 'Yes', no: 'No', sorry: 'Tell us what is blocking you, we will take care of it.', ask: 'Create a request', go: 'Open {n}', nil: 'No guide for “{q}”', nilS: 'Ask us, in your own words.', put: 'Ask this question', off: 'The guides are not answering', offS: 'Check the connection, then try again.', again: 'Try again', by: 'by {c}', mail: 'email', today: 'Today', yday: 'Yesterday', T: { caisse: 'Till', materiel: 'Hardware', equipe: 'Team', stock: 'Stock', restaurant: 'Room and kitchen', pressing: 'Dry cleaning', reservations: 'Bookings', autre: 'Other' } },
    ar: { mine: 'طلباتك', ok: 'شكراً.', did: 'هل ساعدك هذا الدليل؟', yes: 'نعم', no: 'لا', sorry: 'أخبرنا بما يعيقك وسنتكفل به.', ask: 'إنشاء طلب', go: 'فتح {n}', nil: 'لا يوجد دليل عن «{q}»', nilS: 'اطرح علينا سؤالك بكلماتك.', put: 'طرح هذا السؤال', off: 'الأدلة لا تستجيب', offS: 'تحقق من الاتصال ثم أعد المحاولة.', again: 'إعادة المحاولة', by: 'عبر {c}', mail: 'البريد الإلكتروني', today: 'اليوم', yday: 'أمس', T: { caisse: 'الصندوق', materiel: 'الأجهزة', equipe: 'الفريق', stock: 'المخزون', restaurant: 'القاعة والمطبخ', pressing: 'المغسلة', reservations: 'الحجوزات', autre: 'أخرى' } }
  }, w = (k, o) => Object.entries(o || {}).reduce((s, [a, b]) => s.replace('{' + a + '}', b), (W[root.lang] || W.fr)[k]), lang = () => (W[root.lang] ? root.lang : 'fr');
  /* the page each guide speaks of: only one that this shop, and this person, have in their menu */
  const TO = { team: ['equipe'], planning: ['payroll'], 'team-availability': ['payroll'], timeclock: ['payroll'], reservations: ['reservations'], appointments: ['agenda'], inventory: ['stock', 'products'], scanner: ['stock'], expiry: ['stock'], recipes: ['menu', 'recipes'], menu: ['menu'], catalog: ['menu'], kds: ['menu', 'stations'], 'kitchen-printing': ['menu', 'stations'], promotions: ['menu', 'promos'], tables: ['tables'], 'table-service': ['tables'], payments: ['transactions'], reporting: ['rapport'] };
  /* the tills are not a page: they are a window (forms-till.js) */
  const till = () => { let t = null; dispatchEvent(new CustomEvent('kiwi:till', { detail: { take: (x) => { t = x; } } })); return t; };
  const leads = (f) => { if (f === 'caisse') { const x = till(); return x ? { to: 'till', ask: '', n: x.name } : null; } const t = TO[f], a = t && $(`.sidebar nav [data-nav="${t[0]}"]`); return a && !a.hidden ? { to: t[0], ask: t[1] || '' } : null; };
  let open = new Set(), said = new Map(), cur = { k: '', s: '', L: null }, lent = null, dead = false;

  /* ── the guides ── */
  const kind = () => { const v = (window.KiwiVenue && window.KiwiVenue.getCurrentVenueData()) || {}; return String(v.subtype || v.type || (window.KiwiMe && window.KiwiMe.type) || '').toLowerCase(); }, key = () => `kiwi:support:articles:v1:${kind()}:${lang()}`;
  function guides() {
    const k = key(); let s = ''; try { s = localStorage.getItem(k) || ''; } catch (_) { /* nothing kept */ } if (cur.k === k && cur.s === s && cur.L) return cur.L;
    try { const A = JSON.parse(s || 'null'); if (Array.isArray(A) && A.length) { cur = { k, s, L: A }; return A; } } catch (_) { /* asked for again below */ }
    if (lent) { const t = kind(), l = lang(), A = lent.filter((g) => !t || g.types.includes('all') || g.types.includes(t)).map((g) => ({ id: g.id, category: g.category, feature_key: g.feature, title: g.title[l], body: g.body[l] })); cur = { k, s, L: A }; return A; } return null;
  }
  async function bring() {
    dead = false; const k = key(); try {
      if (trial && !window.KiwiEnv.isReal()) lent = await (await fetch('assets/sky/sample-help.json', { cache: 'no-cache' })).json();
      else { const r = await fetch('/api/support/articles?' + new URLSearchParams({ lang: lang(), type: kind() }), { credentials: 'same-origin' }), j = await r.json(); if (!r.ok || !Array.isArray(j.articles)) throw 0; localStorage.setItem(k, JSON.stringify(j.articles)); }
    } catch (_) { dead = true; } L.now();
  }
  const flat = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();
  /* one wrong letter is forgiven in a long word */
  const near = (a, b) => { if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, n = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++n > 1) return false; if (a.length >= b.length) i++; if (b.length >= a.length) j++; } } return n + (a.length - i) + (b.length - j) <= 1; };
  function seek(A, q) { const Q = flat(q).split(' ').filter((x) => x.length > 2 || /\d/.test(x)); if (!Q.length) return A; return A.map((g) => { const t = flat(g.title), b = flat(g.body), all = (t + ' ' + b).split(' '); return { g, n: Q.reduce((s, x) => s + (t.includes(x) ? 9 : b.includes(x) ? 3 : all.some((y) => near(x, y)) ? 2 : -4), 0) }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.g); }

  /* a guide is written as steps, with what is needed before and what one sees when it worked */
  const bold = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'), up = (t) => t.replace(/^./, (c) => c.toUpperCase());
  function told(g) {
    const O = []; let steps = [], end = ''; const flush = () => { if (steps.length) O.push(`<ol>${steps.map((x) => `<li><span>${bold(x)}</span></li>`).join('')}</ol>`); steps = []; };
    String(g.body).split('\n').map((x) => x.trim()).filter(Boolean).forEach((l) => { const n = /^\d+[.)]\s+(.*)$/.exec(l); if (n) { steps.push(n[1]); return; } flush(); const y = /(?:^|\s)(?:Succès|Success|النجاح)\s*[:：]\s*(.+)$/.exec(l); if (y) { end = y[1]; l = l.slice(0, y.index).trim(); } if (l) O.push(`<p>${bold(l)}</p>`); }); flush();
    return O.join('') + (end ? `<p class="ok">${TICK}<span>${bold(up(end))}</span></p>` : '');
  }
  const TICK = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>';
  function row(g) {
    const on = open.has(g.id), to = leads(g.feature_key), v = said.get(g.id), n = to && to.n || to && window.KiwiSkyWords(T($(`.sidebar nav [data-nav="${to.to}"] span:not(.sk-name,.count)`)));
    return `<div class="hc-r${on ? ' on' : ''}" data-key="${esc(g.id)}"><button type="button" class="f" data-hc="row" data-id="${esc(g.id)}" aria-expanded="${on}"><b>${esc(g.title)}</b>${S.ic('down')}</button>${on ? `<div class="in" data-key="in">${told(g)}<footer>${to && n ? `<button type="button" class="ns-l" data-hc="go" data-to="${to.to}" data-ask="${to.ask}"><span>${esc(w('go', { n }))}</span></button>` : ''}<span class="q${v === 'no' ? ' all' : ''}" data-key="${v || 'q'}">${v === 'yes' ? w('ok') : v === 'no' ? w('sorry') : w('did')}</span>${v === 'no' ? `<button type="button" class="ns-l k" data-hc="ask"><span>${w('ask')}</span></button>` : v ? '' : `<button type="button" class="ns-l w" data-hc="yes" data-id="${esc(g.id)}"><span>${w('yes')}</span></button><button type="button" class="ns-l w" data-hc="no" data-id="${esc(g.id)}"><span>${w('no')}</span></button>`}</footer></div>` : ''}</div>`;
  }
  const part = (t, A) => `<section class="hc-s" data-key="${esc(t)}"><h3>${esc((W[root.lang] || W.fr).T[t] || t)}</h3><div class="hc-l">${A.map(row).join('')}</div></section>`;
  /* two columns of about the same height, the longest subject first; one column where there is no room (help.css) */
  function columns(A) { const G = new Map(); A.forEach((g) => G.set(g.category, [...(G.get(g.category) || []), g])); const C = [[], []], n = [0, 0]; [...G].sort((a, b) => b[1].length - a[1].length).forEach(([t, L]) => { const i = n[0] <= n[1] ? 0 : 1; C[i].push(part(t, L)); n[i] += L.length + 1.6; }); return `<div class="hc-2">${C.filter((c) => c.length).map((c, i) => `<div data-key="c${i}">${c.join('')}</div>`).join('')}</div>`; }

  /* ── what was asked already ── */
  const day = (t) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); if (!m) return t; const d = new Date(+m[3], m[2] - 1, +m[1], 12), n = Math.round((new Date().setHours(12, 0, 0, 0) - d) / 864e5); return n === 0 ? w('today') : n === 1 ? w('yday') : window.KiwiSkyDrawing.first(d.toLocaleDateString({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[lang()], { day: 'numeric', month: 'long' })); };
  const asked = () => $$('[data-kh-root] .kpg-rows tbody tr').map((r) => { const C = [...r.cells], b = $('.kpg-badge', r), [s, c] = T(b).split(' · '), via = c && /mail|whatsapp/i.test(c) ? w('by', { c: /mail/i.test(c) ? w('mail') : c }) : ''; return { n: T(C[0]), s: via ? `${s} ${via}` : [s, c].filter(Boolean).join(S.CM), c: b.classList.contains('warn') ? 'good' : '', d: day(T(C[2])) }; });
  const field = (M) => { const go = (Q) => { for (const b of Q || []) { if (!b || typeof b !== 'object') continue; if (b.k === 'find') return b; const x = go(b.L) || go(b.tools); if (x) return x; } return null; }; return go([].concat(M.bar || [])) || go(M.L); };

  L.page('account-help', { bar: true, /* a question that was begun elsewhere (forms-set.js) */ ask(v) { if (v && v.say) ask(null, v.say); }, leave() { open.clear(); said.clear(); }, compose(M, a) {
    const F = field(M), i = $('.sk-own.is[data-own="account-help"] .hc-q input'), q = String(i ? i.value : (F && F.v) || '').trim(), A = guides(), R = q ? [] : asked(), O = []; if (!A && !dead && !bring.on) { bring.on = true; bring().finally(() => { bring.on = false; }); }
    if (F) O.push(['find', 'div', 'hc-q', a.D.find(F)]);
    if (R.length) O.push(['mine', 'section', 'rs-sec hc-m', `<header class="ns-h"><div><h3>${w('mine')}</h3></div></header><div class="lv-rows">${R.map((r) => `<div class="lv-row" data-key="${esc(r.n)}"><span class="lv-w"><b><bdi>${esc(r.n)}</bdi></b><small>${esc(r.d)}</small></span><span class="lv-b ${r.c}">${esc(r.s)}</span></div>`).join('')}</div>`]);
    if (!A) { if (dead) O.push(['off', 'section', 'rs-sec hc-0', `<h3>${w('off')}</h3><p>${w('offS')}</p><button type="button" class="ns-l k" data-hc="again"><span>${w('again')}</span></button>`]); return O; }
    if (!q) { O.push(['all', 'section', 'rs-sec', columns(A)]); return O; }
    const Z = seek(A, q); O.push(Z.length ? ['hits', 'section', 'rs-sec', `<div class="hc-l one">${Z.map(row).join('')}</div>`] : ['none', 'section', 'rs-sec hc-0', `<h3>${esc(w('nil', { q }))}</h3><p>${w('nilS')}</p><button type="button" class="ns-l k" data-hc="put"><span>${w('put')}</span></button>`]); return O;
  } });

  /* what is typed is answered at once: today's page, which hears it too, is one letter late */
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('.sk-own[data-own="account-help"] .hc-q')) L.now(); });
  if (window.KiwiSkyWords) window.KiwiSkyWords.more({ fr: { 'Centre d\'aide': 'Centre d’aide' } });

  /* ── presses ── */
  const ask = (b, text) => { const c = $('.genpage-head [data-kh-contact], [data-kh-contact]'); if (!c) return; L.press(c, b); if (text) setTimeout(() => { const t = $('[data-kh-summary]'); if (t && !t.value) { t.value = text; t.dispatchEvent(new Event('input', { bubbles: true })); } }, 60); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-hc]'), h = b && b.closest('.sk-own[data-own="account-help"]'); if (!h) return; const k = b.dataset.hc, id = b.dataset.id;
    if (k === 'row') { const r = b.parentElement; S.unfold(r, () => { if (!open.delete(id)) open.add(id); L.now(); }); if (open.has(id)) S.within(r); }
    else if (k === 'go' && b.dataset.to === 'till') { const x = till(); if (x) x.open(b); }
    else if (k === 'go' && L.add(b.dataset.to)) window.KiwiSkyTrip.open(b.dataset.to, b.dataset.ask || null, $('span', b));
    else if (k === 'yes' || k === 'no') { said.set(id, k); L.now(); if (!trial) fetch('/api/support/articles', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'feedback', article_id: id, helpful: k === 'yes', store_type: kind() }) }).catch(() => {}); }
    else if (k === 'ask') { const g = (guides() || []).find((x) => x.id === b.closest('.hc-r').dataset.key); ask(b, g ? g.title + (lang() === 'fr' ? ' : ' : ': ') : ''); }
    else if (k === 'put') { const i = $('.hc-q input', h); ask(b, i ? i.value.trim() : ''); }
    else if (k === 'again') bring();
  });
})();
