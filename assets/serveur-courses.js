/* Kiwi Serveur · le service par plats (God mode › courseMenu, « Course menu »,
 * éteint par défaut).
 *
 * Une table commande entrées, plats et desserts d'un coup. « Lancer » n'envoie
 * que le premier service ; les plats et les desserts restent sur le téléphone,
 * annoncés à la cuisine (« En attente · Plats ») sans être lancés. Le serveur
 * les réclame d'un geste (« Réclamer les plats »), ou le chef les lance depuis
 * l'écran cuisine : sa demande arrive par le sondage de la file
 * (`following[].fire`) et c'est ce téléphone, qui tient les lignes, qui fait
 * la réclame. « Encaisser » et « Imprimer » lancent d'abord tout ce qui attend.
 *
 * Le service d'une ligne : son choix explicite (`crs`), sinon celui de sa
 * catégorie (`course`, 0 à 3), sinon une lecture du nom de la catégorie. Une
 * formule part en un seul bon (le serveur valide le menu et ses choix
 * ensemble) : elle prend le premier service de ses choix.
 *
 * Chargé à la demande par kiwi-serveur.html (la page est à son plafond de
 * scripts). Le noyau (serveur-app.js) ne lit aucun nom d'ici : il pose sa
 * question par l'événement synchrone `kiwi-serveur-course` (svCourseAsk) et lit
 * `detail.out`. Sans ce fichier, ou interrupteur éteint, la réponse est vide et
 * l'app se comporte exactement comme avant. */

/* ── L'interrupteur, lu pour CE commerce ────────────────────────────────── */
let svCourseFlag = null;
const svCourseTarget = new Map();   // table → service réclamé pendant l'envoi
const svCourseSeen = new Set();     // demandes du chef déjà traitées
function svCourseOn() { return svCourseFlag === true; }
function svCourseLoadFlag() {
  const slug = typeof svSlug === 'function' ? svSlug() : '';
  if (!slug || (typeof SV_DEMO !== 'undefined' && SV_DEMO)) return;
  const key = 'kiwi:courseMenu:' + slug;
  try { const saved = localStorage.getItem(key); if (saved != null && svCourseFlag == null) svCourseFlag = saved === '1'; } catch (_) {}
  fetch('/api/config?merchant=' + encodeURIComponent(slug), { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.features || typeof d.features !== 'object') return;
      const on = d.features.courseMenu === true, was = svCourseFlag;
      svCourseFlag = on;
      try { localStorage.setItem(key, on ? '1' : '0'); } catch (_) {}
      if (was !== on && typeof activeTableId !== 'undefined' && activeTableId) { try { renderTableDetail(); } catch (_) {} }
    })
    .catch(() => {});
}

/* ── Le service d'une ligne ─────────────────────────────────────────────── */
const SV_COURSE_PLURAL = ['Sans service', 'Entrées', 'Plats', 'Desserts'];
const SV_COURSE_ONE = ['Direct', 'Entrée', 'Plat', 'Dessert'];
const SV_COURSE_FIRE = ['', 'Réclamer les entrées', 'Réclamer les plats', 'Réclamer les desserts'];
function svCourseGuess(name) { const s = String(name || '').toLowerCase();
  if (/dessert|sucr[ée]|p[âa]tisser|glace|douceur|gourmandise|sweet/.test(s)) return 3;
  if (/entr[ée]e|starter|appeti[sz]er|hors[ -]d|mezz[eé]|soupe|tapas|antipast/.test(s)) return 1;
  if (/\bplats?\b|\bmains?\b|principa|tajine|couscous|grillade|viande|poisson|p[âa]tes|pasta|pizza|burger|sp[ée]cialit/.test(s)) return 2;
  return 0; }
const svCrsValid = (v) => Number.isInteger(v) && v >= 0 && v <= 3;
function svCourseOfItem(id) {
  const pool = [].concat(typeof svFormulaItems !== 'undefined' ? svFormulaItems : [], typeof menuItems !== 'undefined' ? menuItems : []);
  const item = pool.find((x) => x && String(x.id) === String(id));
  if (!item) return 0;
  const cat = (typeof svCats !== 'undefined' ? svCats : []).find((c) => c && c.id === item.cat);
  const own = cat && cat.course != null && cat.course !== '' ? Number(cat.course) : NaN;
  if (svCrsValid(own)) return own;
  return svCourseGuess(cat ? cat.name : item.cat);
}
function svCrsOf(l, all) {
  if (!l) return 0;
  const own = svCrsValid(l.crs) ? l.crs : null;
  if (l.kind === 'formula-part' && l.formulaUid) {
    const parent = (all || []).find((p) => p && p.kind === 'formula' && p.formulaUid === l.formulaUid);
    if (parent) return svCrsOf(parent, all);
    return own != null ? own : svCourseOfItem(l.id);
  }
  if (own != null) return own;
  if (l.kind === 'formula' && l.formulaUid) {
    const parts = (all || []).filter((p) => p && p.kind === 'formula-part' && p.formulaUid === l.formulaUid)
      .map((p) => (svCrsValid(p.crs) ? p.crs : svCourseOfItem(p.id))).filter((c) => c > 0);
    if (parts.length) return Math.min(...parts);
  }
  return svCourseOfItem(l.id);
}
const svUnsent = (l) => Math.max(0, (+(l && l.qty) || 0) - (+(l && l.sentQty) || 0));

/* Jusqu'où part le prochain « Lancer ». `called` : le service le plus avancé
 * déjà parti. Si un plat laissé derrière par un envoi précédent attend encore
 * (`committed`), on n'avance pas : il faut le réclamer. Sinon on lance le
 * premier service qui reste (un dessert commandé après les plats part tout de
 * suite). Fonction pure : tools/course-menu-serveur-test.mjs l'exécute. */
function svCourseLimit(lines, crsOf) {
  let called = 0, waiting = false, next = 0;
  (lines || []).forEach((l) => { if (l && (+l.sentQty || 0) > 0) called = Math.max(called, crsOf(l)); });
  (lines || []).forEach((l) => {
    if (!l || Math.max(0, (+l.qty || 0) - (+l.sentQty || 0)) <= 0) return;
    const c = crsOf(l);
    if (c <= called) return;
    if (l.committed) waiting = true;
    if (!next || c < next) next = c;
  });
  return waiting ? called : Math.max(called, next);
}
function svCourseLimitFor(tableId, all) {
  const limit = svCourseLimit(all, (l) => svCrsOf(l, all));
  return Math.max(limit, svCourseTarget.get(tableId) || 0);
}

/* ── Les crochets du noyau (serveur-app.js › svSendOrderBatch) ──────────── */
function svCourseHeld(tableId, l, all) {
  if (!svCourseOn() || !l || svUnsent(l) <= 0) return false;
  return svCrsOf(l, all) > svCourseLimitFor(tableId, all);
}
function svCourseSkip(tableId, l, all) { return svCourseHeld(tableId, l, all); }
function svCourseLine(payload, l, all) {
  if (!svCourseOn()) return;
  const c = svCrsOf(l, all);
  if (c) payload.crs = c;
}
/* Le lot figé (svWritePending) garde sa réclame et son annonce : un renvoi
   après une coupure dit la même chose à la cuisine. */
function svCoursePending(tableId) {
  if (!svCourseOn()) return {};
  const all = tableOrders[tableId] || [];
  const out = {};
  if (svCourseTarget.get(tableId)) out.course = 'suite';
  const left = all.filter((l) => svCourseHeld(tableId, l, all));
  left.forEach((l) => { l.committed = true; });
  const following = left.filter((l) => l.kind !== 'formula')
    .map((l) => ({ name: String(l.name || ''), qty: svUnsent(l), crs: svCrsOf(l, all), station: String(l.station || '') }))
    .filter((f) => f.name && f.crs);
  if (following.length) out.following = following.slice(0, 40);
  return out;
}
function svCourseNothingFresh(tableId, all) {
  if (!svCourseOn()) return false;
  return !(all || []).some((l) => svUnsent(l) > 0 && !svCourseHeld(tableId, l, all));
}

/* ── Réclamer ───────────────────────────────────────────────────────────── */
function svCourseFire(tableId, n) {
  if (!svCourseOn() || !n || typeof svSendOrder !== 'function') return Promise.resolve(null);
  svCourseTarget.set(tableId, n);
  const done = () => { if (svCourseTarget.get(tableId) === n) svCourseTarget.delete(tableId); };
  return svSendOrder(tableId).then((res) => {
    done();
    const all = tableOrders[tableId] || [];
    if (res && res.ok && !all.some((l) => svUnsent(l) > 0 && !svCourseHeld(tableId, l, all))) dirtyOrders.delete(tableId);
    if (res && res.ok && !res.nothing && typeof publishServiceTableState === 'function' && tables[tableId]) {
      try { publishServiceTableState(tableId, tables[tableId].status, tables[tableId].covers, false); } catch (_) {}
    }
    try { if (typeof svTouchDrafts === 'function') svTouchDrafts(); } catch (_) {}
    if (activeTableId === tableId) { try { renderTableDetail(); } catch (_) {} }
    return res;
  }, (err) => { done(); throw err; });
}
function svCourseFireMsg(tableId, n, res, byKitchen) {
  const what = SV_COURSE_PLURAL[n] || '';
  const e = n === 1 ? 'es' : 's';   /* les entrées, réclamées ; les plats, réclamés */
  if (res && res.ok && !res.nothing) return `Table ${tableId} · ${what} ${byKitchen ? 'lancé' + e + ' par la cuisine' : 'réclamé' + e}`;
  return `Table ${tableId} · ${(typeof SV_SEND_MSG !== 'undefined' && res && SV_SEND_MSG[res.error]) || 'envoi impossible'}`;
}
/* « Encaisser », « Imprimer » : ce qui attend part d'abord, puis le geste
   reprend tout seul. Rend true quand il a pris la main. */
function svCourseFireAll(tableId, action) {
  if (!svCourseOn()) return false;
  const all = tableOrders[tableId] || [];
  if (!all.some((l) => svCourseHeld(tableId, l, all))) return false;
  svCourseFire(tableId, 3).then((res) => {
    toast(employeeTranslation(svCourseFireMsg(tableId, 3, res, false)), 3600);
    if (!(res && res.ok)) return;
    const again = document.querySelector(`#td-footer [data-action="${action}"]`);
    if (again && activeTableId === tableId) again.click();
  });
  return true;
}
/* Le chef a lancé un service (_queue-courses.js › fireCourse). Seul l'appareil
   qui tient les plats peut le faire : ce téléphone, ou la caisse. */
function svCourseFireRequest(order, table) {
  if (!svCourseOn() || !order || !table || !Array.isArray(order.following)) return;
  const fired = order.following.filter((f) => f && f.fire && +f.crs > 0);
  if (!fired.length) return;
  const n = Math.max(...fired.map((f) => +f.crs));
  const key = order.id + ':' + n + ':' + Math.max(...fired.map((f) => +f.fire));
  if (svCourseSeen.has(key)) return;
  svCourseSeen.add(key);
  setTimeout(() => {
    const all = tableOrders[table] || [];
    if (!all.some((l) => svCourseHeld(table, l, all) && svCrsOf(l, all) <= n)) return;
    svCourseFire(table, n).then((res) => { if (res && res.ok && !res.nothing) toast(employeeTranslation(svCourseFireMsg(table, n, res, true)), 4200); });
  }, 0);
}

/* ── L'addition, rangée par service (service-runtime.js › renderTableDetail) */
function svCourseDecorate(tableId, body, all) {
  if (!svCourseOn() || !body) return;
  const list = body.querySelector('.td-order-list');
  if (!list) return;
  const nodes = new Map(Array.from(list.querySelectorAll(':scope > .td-item[data-order-uid]')).map((el) => [el.getAttribute('data-order-uid'), el]));
  const tr = (s) => employeeTranslation(s);
  const groups = new Map();
  all.forEach((l) => {
    if (!l || !nodes.has(String(l.uid))) return;
    const c = svCrsOf(l, all);
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(l);
  });
  const waiting = all.filter((l) => svCourseHeld(tableId, l, all)).map((l) => svCrsOf(l, all));
  const nextWaiting = waiting.length ? Math.min(...waiting) : 0;
  const frag = document.createDocumentFragment();
  [1, 2, 3, 0].forEach((c) => {
    const lines = groups.get(c);
    if (!lines || !lines.length) return;
    const held = lines.some((l) => svCourseHeld(tableId, l, all));
    const fresh = lines.some((l) => svUnsent(l) > 0 && !svCourseHeld(tableId, l, all));
    const state = held ? 'En attente' : fresh ? 'À envoyer' : 'Envoyé';
    const head = document.createElement('div');
    head.className = 'td-course-head' + (held ? ' is-waiting' : '');
    head.innerHTML = `<span class="td-course-name">${esc(tr(SV_COURSE_PLURAL[c]))}</span><span class="td-course-state">${esc(tr(state))}</span>`;
    frag.appendChild(head);
    lines.forEach((l) => {
      const el = nodes.get(String(l.uid));
      if (!el) return;
      if (held && svCourseHeld(tableId, l, all)) el.classList.add('td-item--waiting');
      if (svUnsent(l) > 0 && l.kind !== 'formula-part') {
        const current = svCrsOf(l, all);
        const pick = document.createElement('select');
        pick.className = 'td-crs';
        pick.setAttribute('data-course-set', String(l.uid));
        pick.setAttribute('aria-label', tr('Service') + ' · ' + String(l.name || ''));
        pick.innerHTML = [1, 2, 3, 0].map((v) => `<option value="${v}"${v === current ? ' selected' : ''}>${esc(tr(SV_COURSE_ONE[v]))}</option>`).join('');
        el.appendChild(pick);
      }
      frag.appendChild(el);
    });
    if (c && c === nextWaiting) {
      const fire = document.createElement('button');
      fire.type = 'button';
      fire.className = 'td-btn ghost sm td-course-fire';
      fire.setAttribute('data-course-fire', String(c));
      fire.textContent = tr(SV_COURSE_FIRE[c]);
      frag.appendChild(fire);
    }
  });
  nodes.forEach((el) => { if (!el.parentNode || el.parentNode === list) frag.appendChild(el); });
  list.replaceChildren(frag);
}

/* ── Les gestes de l'addition ──────────────────────────────────────────── */
document.addEventListener('change', (e) => {
  const pick = e.target && e.target.closest && e.target.closest('#td-body select[data-course-set]');
  if (!pick || !activeTableId) return;
  const line = (tableOrders[activeTableId] || []).find((l) => l && String(l.uid) === pick.getAttribute('data-course-set'));
  const v = Number(pick.value);
  if (!line || !svCrsValid(v) || svUnsent(line) <= 0) return;
  line.crs = v;
  dirtyOrders.add(activeTableId);
  try { if (typeof svTouchDrafts === 'function') svTouchDrafts(); } catch (_) {}
  renderTableDetail();
});
document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest && e.target.closest('#td-body [data-course-fire]');
  if (!btn || !activeTableId || btn.disabled) return;
  const id = activeTableId, n = Number(btn.getAttribute('data-course-fire'));
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  const tr = (t) => employeeTranslation(t);
  btn.textContent = tr('Envoi en cours…');
  svCourseFire(id, n).then((res) => {
    toast(employeeTranslation(svCourseFireMsg(id, n, res, false)), res && res.ok ? 2400 : 4200);
    if (!(res && res.ok) && activeTableId === id) renderTableDetail();
  });
});

/* Le noyau demande ; la réponse revient dans `detail.out`. */
document.addEventListener('kiwi-serveur-course', (e) => {
  const d = e.detail || {};
  if (d.op === 'held') d.out = svCourseHeld(d.tableId, d.l, d.all);
  else if (d.op === 'line') svCourseLine(d.payload, d.l, d.all);
  else if (d.op === 'pending') d.out = svCoursePending(d.tableId);
  else if (d.op === 'fire-all') d.out = svCourseFireAll(d.tableId, d.action);
  else if (d.op === 'fire-request') svCourseFireRequest(d.order, d.table);
  else if (d.op === 'nothing-fresh') d.out = svCourseNothingFresh(d.tableId, d.all);
  else if (d.op === 'decorate') svCourseDecorate(d.tableId, d.body, d.all);
});

function svCourseBoot() {
  svCourseLoadFlag();
  setInterval(svCourseLoadFlag, 5 * 60 * 1000);
  if (typeof activeTableId !== 'undefined' && activeTableId) { try { renderTableDetail(); } catch (_) {} }
}
svCourseBoot();
