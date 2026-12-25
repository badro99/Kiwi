/* Kiwi · assets/kiwi-ai/host.js : la porte de Kiwi AI dans le tableau de bord.
 *
 * Kiwi AI (assets/kiwi-ai/kiwi-ai.js) ne se charge qu'au premier besoin. Ce fichier décide s'il peut
 * s'ouvrir, lui dit quelle boutique, quelle langue et quelle personne, et lui prête ce que seul le
 * tableau de bord sait faire : écrire un prix dans la carte ou le catalogue, ouvrir une page.
 *
 * Ses boutons sont ceux d'assets/agent.js, qui passe toujours son propre tiroir (`classic`) : il s'ouvre à la place de Kiwi AI quand
 * celui-ci ne peut pas, soit la démonstration locale, un commerce hors du Maroc, la vue équipe, le mode confidentialité (chiffres
 * masqués, que cette page-ci ne masquerait pas), ou un fichier qui ne charge pas.
 * localStorage.kiwiAi = 'classic' garde l'ancien partout, sans mise en ligne. */
(function () {
  'use strict';
  const APP = 'assets/kiwi-ai/kiwi-ai.js', PRINT = 'ha84bae23e8', USED = 'kiwiAiUsed', SLOW = 15000; /* PRINT : écrite par tools/build-kiwi-ai.mjs */
  const html = document.documentElement, W = window;
  const mem = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
  const slug = () => { try { return String(W.KiwiCloudDoc.currentSlug() || ''); } catch (_) { return ''; } };
  const real = () => { try { return !!W.KiwiEnv.isReal(); } catch (_) { return false; } };
  const scoped = () => { try { const p = new URLSearchParams(location.search); return p.has('op') || p.has('merchant'); } catch (_) { return false; } };
  const dark = () => html.dataset.theme === 'dark', role = () => String(W.__kiwiRole || mem('kiwiRole') || '');
  const paid = () => { try { return !W.KiwiSubscription || W.KiwiSubscription.active(); } catch (_) { return true; } };
  /* Sa monnaie et ses impôts sont ceux du Maroc : un commerce d'ailleurs garde l'ancien assistant (assets/country-catalog.js). */
  const abroad = () => { const c = W.KiwiConfig && W.KiwiConfig.countryProfile; return [c && c.code, html.getAttribute('data-kiwi-country')].some((x) => x && x !== 'MA'); };
  const can = () => mem('kiwiAi') !== 'classic' && real() && !!slug() && paid() && !abroad() && !/kiwi-privacy-(?:mode|pending)/.test(html.className) && ['', 'owner', 'manager'].includes(role());

  /* ── le fichier : demandé une fois, redemandé s'il s'est perdu en route ── */
  const address = (more) => new URL(`${APP}?v=${PRINT}${more || ''}`, document.baseURI).href;
  const run = (url) => new Promise((ok, no) => {
    const s = document.createElement('script'), miss = () => { s.remove(); no(new Error('kiwi-ai')); }, timer = setTimeout(miss, SLOW);
    s.src = url; s.onload = () => { clearTimeout(timer); ok(); }; s.onerror = () => { clearTimeout(timer); miss(); }; document.head.append(s);
  });
  async function get() {
    await run(address()); if (W.KiwiAI && W.KiwiAI.PRINT === PRINT) return W.KiwiAI;
    /* Juste après une mise en ligne, l'ancien fichier peut sortir sous la nouvelle adresse (kiwi-sw.js, 15 déc. 2026) : il ne reste pas
     * dans le cache, et une adresse neuve rend celui que le serveur a vraiment. Une page ouverte depuis hier reçoit ainsi le plus récent. */
    try { for (const k of await caches.keys()) await (await caches.open(k)).delete(address()); } catch (_) { /* pas de cache ici */ }
    await run(address('&again=' + Date.now().toString(36))); if (!W.KiwiAI) throw new Error('kiwi-ai'); return W.KiwiAI;
  }
  let asked = null;
  const load = () => asked || (asked = get().catch((e) => { asked = null; throw e; }));
  /* Le doigt se pose : le fichier part avant que la page n'ait reçu le clic. */
  const DOORS = '[data-action="open-assistant"], .ai-btn, [data-kw-tab="ai"], .hai-input';
  ['pointerdown', 'focusin'].forEach((type) => document.addEventListener(type, (e) => { if (!asked && e.target.closest && e.target.closest(DOORS) && can()) load().catch(() => {}); }, { capture: true, passive: true }));
  /* Qui l'a déjà ouvert sur cet appareil l'aura d'avance ; les autres n'en paient pas le poids. */
  function early() { if (!mem(USED) || asked || !can() || (navigator.connection && navigator.connection.saveData)) return; const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'script'; l.href = address(); document.head.append(l); }

  /* ── le voile : la page répond au doigt même quand le réseau traîne ── */
  function veil(cancel) {
    const v = document.createElement('div'), g = document.createElement('div'), night = dark(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    v.style.cssText = `position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:${night ? '#04110C' : '#F7F5F0'}`; v.setAttribute('role', 'status'); v.setAttribute('aria-label', 'Kiwi AI'); v.dataset.kiwiAiVeil = '';
    g.style.cssText = `width:220px;height:220px;border-radius:50%;background:radial-gradient(closest-side, ${night ? 'rgba(125,242,176,.34)' : 'rgba(11,110,79,.24)'}, transparent)`; v.append(g); v.addEventListener('click', cancel); document.body.append(v);
    if (!calm && v.animate) { v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }); g.animate([{ transform: 'scale(.82)', opacity: .5 }, { transform: 'scale(1.08)', opacity: 1 }], { duration: 900, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }); }
    return () => v.remove();
  }

  /* ── la touche Retour du téléphone : elle referme ce qui est ouvert dans Kiwi AI, le ramène à son accueil, puis le quitte ; jamais
   * le tableau de bord. Un étage, une entrée dans l'historique, et une d'avance : elles se posent sous le doigt, jamais au moment du
   * Retour, parce que Chrome saute les entrées qu'une page ajoute sans qu'on l'ait touchée. ── */
  let live = null, gone = Promise.resolve(), serial = Date.now();
  const depth = () => { const s = history.state && history.state.kiwiAi; return live && s && s.id === live.id ? s.n : 0; };
  function deepen() {
    if (!live) return; const need = live.app.layers() + 2;
    try { for (let n = depth(); n < need;) history.pushState({ ...(history.state || {}), kiwiAi: { id: live.id, n: ++n } }, ''); live.at = depth(); } catch (_) { /* sans historique, la croix ferme */ }
  }
  W.addEventListener('popstate', () => { if (!live) return; const was = live.at; live.at = depth(); if (live.at < was) live.app.retreat(); });
  document.addEventListener('click', () => { if (live) setTimeout(deepen, 0); }, true);
  function closed() {
    const was = live, n = depth(); live = null; if (!was) return; html.style.overflow = was.overflow; tint(was.tint);
    /* Les entrées posées s'enlèvent ; une page ne s'ouvre qu'ensuite, sinon l'adresse d'avant la remplacerait. */
    gone = !n ? Promise.resolve() : new Promise((ok) => { const done = () => { W.removeEventListener('popstate', done); clearTimeout(t); ok(); }, t = setTimeout(done, 400); W.addEventListener('popstate', done); history.go(-n); });
  }
  const metas = () => [...document.querySelectorAll('meta[name="theme-color"]')];
  const tint = (to) => metas().map((m, i) => { const was = m.content; m.content = Array.isArray(to) ? to[i] || was : to; return was; });

  /* ── ce que le tableau de bord prête ── */
  const no = (code) => Object.assign(new Error(code), { code });
  /* Un prix, ou un article retiré : par les mêmes fonctions que les pages Menu et Inventaire, qui publient à la caisse. */
  async function save(merchant, kind, rows) {
    if (slug() !== merchant) throw no('nohost'); if (W.KiwiSubscription && !W.KiwiSubscription.guard()) throw no('right');
    const dishes = rows.filter((r) => r.src === 'menu'), goods = rows.filter((r) => r.src !== 'menu'), M = W.KiwiMenuStore, C = W.KiwiBoutiqueCatalog;
    if ((dishes.length && !M) || (goods.length && !C)) throw no('nohost');
    /* Un article que cette page ne connaît pas encore : rien n'est écrit, pas même les autres. */
    const known = new Set(dishes.length ? (M.items() || []).map((x) => x.id) : []); if (dishes.some((r) => !known.has(r.id)) || goods.some((r) => !C.getProduct(r.id))) throw no('nohost');
    for (const r of dishes) M.updateItem(r.id, kind === 'avail' ? { avail: r.to } : { price: r.to });
    if (goods.length) C.batch(() => goods.forEach((r) => (kind === 'avail' ? C.archiveProduct(r.id, !r.to) : C.updateProduct(r.id, { priceMAD: r.to }))));
  }
  /* Le nom d'une page est celui de son lien (« nav-equipe ») ; la carte s'appelle autrement selon le métier. */
  const PAGES = { team: ['equipe'], menu: ['menu', 'inventory', 'products', 'services', 'categories', 'stock'], charges: ['expenses', 'depenses'] };
  /* Comme un lien de vue (assets/view-link.js) : le lien de la barre s'il se voit, sinon son action. */
  function page(name) {
    const H = (W.Kiwi && W.Kiwi.handlers) || {};
    gone.then(() => {
      if (name === 'identity') {
        /* La fiche de l'établissement : ICE, IF, RC, patente, CNSS, adresse. Ouvrir le profil pose son éditeur. */
        if (H['account-profile']) H['account-profile'](); const all = [...document.querySelectorAll('[data-action="account-edit-business"]')], id = W.KiwiVenue && W.KiwiVenue.getVenue ? W.KiwiVenue.getVenue() : '';
        const b = all.find((x) => x.dataset.arg === id) || all[0]; if (b) b.click(); return;
      }
      const short = String(name).replace(/^nav-/, ''), keys = PAGES[short] || [short], links = keys.map((key) => document.querySelector(`.sidebar nav a[data-nav="${key}"]`)), seen = links.findIndex((a) => a && a.offsetParent !== null);
      if (seen >= 0) return void links[seen].click(); const i = links.findIndex((a, k) => a && a.style.display !== 'none' && H['nav-' + keys[k]]), key = keys[i >= 0 ? i : 0];
      /* « Horaires », « Ticket », « Fidélité » n'ont pas de lien dans la barre : leur propre action les ouvre. */
      const go = H['nav-' + key] || H[name]; if (go) go();
    });
  }
  /* La personne dont le code a ouvert le tableau de bord, sinon le patron du compte. Vue d'un opérateur : personne. « Bonjour Gérant »
   * n'est pas un bonjour : un nom de poste, une adresse ou un numéro ne se disent pas. */
  const POST = /^(patron(ne)?|g[ée]rant[es]?|owner|manager|admin\w*|propri[ée]taire|responsable|caisse|test|المالك|المالكة|المدير|المديرة|المسير|المسيرة|صاحب|صاحبة)$/i;
  const first = (v) => { const n = String(v || '').trim(), one = n.split(/\s+/)[0]; return !one || /[@\d]/.test(n) || POST.test(one) ? '' : one; };
  const who = () => (scoped() ? '' : first(W.__kiwiStaffName) || (role() === 'manager' ? '' : first(mem('kiwiOwnerName'))));

  let opening = 0;
  async function start(classic, more) {
    if (live) { live.app.open({ ...facts(), ...more }); return; }
    const n = ++opening; let off = null; const wait = setTimeout(() => { off = veil(() => { opening++; off(); }); }, 120);
    let kit = null; try { kit = await load(); } catch (_) { /* l'ancien prend le relais */ }
    clearTimeout(wait); if (n !== opening) return; if (!kit) { if (off) off(); return void classic(more.ask || ''); }
    live = { overflow: html.style.overflow, tint: [], id: ++serial, at: 0, app: null }; live.app = kit.open({ ...facts(), ...more, onclose: closed }); if (off) off();
    html.style.overflow = 'hidden'; live.tint = tint(dark() ? '#04110C' : '#F7F5F0'); deepen(); try { localStorage.setItem(USED, '1'); } catch (_) { /* rien */ } watch();
  }
  function facts() {
    const merchant = slug(), lang = (html.lang || 'fr').slice(0, 2);
    return { merchant, lang, dark: dark(), who: who(), account: mem('kiwiAccountKey'), person: String(W.__kiwiStaffId || W.__kiwiStaffName || role()), host: { save: (kind, rows) => save(merchant, kind, rows), page } };
  }
  /* Une autre boutique arrive derrière lui : Kiwi AI ne garde pas les chiffres de la précédente à l'écran. */
  let watching = false;
  function watch() { if (watching || !W.KiwiVenue || !W.KiwiVenue.subscribe) return; watching = true; W.KiwiVenue.subscribe(() => { if (live && live.app.o.merchant !== slug()) live.app.close(); }); }

  W.KiwiAIHost = {
    can,
    /* classic : le tiroir d'avant. Une action arrive avec son bouton, sa question dans data-prefill. */
    open(classic, a, b) {
      const q = typeof a === 'string' ? a : typeof b === 'string' ? b : (a && a.dataset && a.dataset.prefill) || '';
      if (!can()) return classic(q || undefined); return start(classic, q.trim() ? { ask: q.trim() } : {});
    },
  };
  /* assets/agent.js s'exécute avant celui-ci (même vague, plus haut dans la page) : ses boutons passent par cette porte. */
  if (W.KiwiAgent) W.KiwiAgent.front = W.KiwiAIHost.open;

  /* ── une photo jointe à la question de l'accueil (trombone, glissée ou collée) s'ouvre dans Kiwi AI, qui la lit aussitôt.
   * assets/agent-voice.js la gardait pour un envoi dont la réponse s'écrivait dans un tiroir resté fermé : rien ne s'affichait. ── */
  const inBox = (e, sel) => (e.target.closest && e.target.closest(sel) && can()), mine = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const send = (files) => { const L = [...(files || [])]; if (L.length) start(() => {}, { photos: L }); return L.length; };
  document.addEventListener('click', (e) => {
    if (!inBox(e, '.hai-input .kv-attach')) return; mine(e); const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*,application/pdf'; f.multiple = true; f.hidden = true;
    f.addEventListener('change', () => { send(f.files); f.remove(); }); f.addEventListener('cancel', () => f.remove()); document.body.append(f); f.click();
  }, true);
  document.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length && inBox(e, '.hai-input')) { mine(e); e.target.closest('.hai-input').classList.remove('kv-dragover'); send(e.dataTransfer.files); } }, true);
  document.addEventListener('paste', (e) => { const L = e.clipboardData ? [...e.clipboardData.files] : []; if (L.length && inBox(e, '.hai-input')) { mine(e); send(L); } }, true);
  const idle = W.requestIdleCallback || ((f) => setTimeout(f, 2500)); W.addEventListener('kiwi:dashboard-unlocked', () => setTimeout(() => idle(early), 6000), { once: true });
})();
