/* Kiwi Serveur · table réglée, clients encore assis (God mode › tableStaysPaid,
 * éteint par défaut, allumé par défaut pour Browse).
 *
 * Le serveur dit si l'option est allumée pour ce commerce
 * (`liveEmployeeState.store.tablesStayPaid`, functions/api/employee.js). Allumée,
 * un paiement laisse la table « Réglée » avec ses couverts (serveur/payments.js
 * et /api/sale), et la toucher ouvre ici la fenêtre « Nouvelle table » :
 *   - « Nouvelle commande » : le même groupe commande une autre tournée, une
 *     nouvelle addition s'ouvre, couverts déjà choisis ;
 *   - « Libérer la table » : ils sont partis, la table redevient libre partout.
 * Sans geste, le serveur la lit libre trente minutes après le paiement
 * (functions/api/_paid-stay.js).
 *
 * Chargé à la demande par kiwi-serveur.html (la page est à son plafond de
 * scripts), comme serveur-courses.js. Le noyau lui demande par l'événement
 * synchrone `kiwi-serveur-paid-stay` (pas de global partagé) : sans ce
 * fichier, personne ne répond et une table réglée dit « déjà réglée » comme avant. */

function svPaidStayPick(fr, en, ar) {
  return typeof employeePick === 'function' ? employeePick(fr, en, ar) : fr;
}

function svPaidStayTr(s) {
  return typeof employeeTranslation === 'function' ? employeeTranslation(s) : s;
}

/* La fenêtre reprend son visage de « Nouvelle table » dès qu'elle se ferme. */
function svPaidModalReset() {
  const modal = document.getElementById('new-table-modal');
  if (!modal) return;
  const tr = svPaidStayTr;
  const badge = modal.querySelector('.split-badge'), go = document.getElementById('nt-confirm'), free = document.getElementById('nt-free');
  if (badge) badge.textContent = tr('Nouvelle table');
  if (go) go.innerHTML = '<i data-icon="door_open"></i> ' + tr('Ouvrir');
  if (free) { free.hidden = true; free.onclick = null; }
}

function svPaidTableFree(id) {
  const row = tables[id];
  if (!row || row.status !== 'khlass') return;
  row.status = 'khawya';
  row.covers = 0;
  row.elapsed = 0;
  delete row.paidAt;
  try { renderTables(); } catch (_) {}
  const t = svPaidStayPick;
  publishServiceTableState(id, 'khawya', 0, false).then((r) => {
    if (r && r.ok) toast(t(`Table ${id} libérée`, `Table ${id} is free`, `الطاولة ${id} متاحة`));
    else toast(t(`Table ${id} · libération non enregistrée, réessayez`, `Table ${id} · not freed, try again`, `الطاولة ${id} · لم يُسجَّل التحرير، أعد المحاولة`), 4800);
  });
}

function svPaidTableOpen(id) {
  const t = tables[id];
  if (!t) return;
  openNewTableModal(id);
  const modal = document.getElementById('new-table-modal');
  if (!modal || !modal.classList.contains('is-open')) return;   // mode consultation : la garde a déjà parlé
  const mins = Math.max(0, Math.round((Date.now() - (Number(t.paidAt) || Date.now())) / 60000));
  const tr = svPaidStayTr;
  const badge = modal.querySelector('.split-badge'), go = document.getElementById('nt-confirm'), free = document.getElementById('nt-free');
  if (badge) badge.textContent = tr('Réglée') + ' · ' + employeeMinuteCount(mins);
  if (go) go.innerHTML = '<i data-icon="restaurant"></i> ' + tr('Nouvelle commande');
  if (free) {
    free.hidden = false;
    free.onclick = () => {
      modal.classList.remove('is-open');
      newTableId = null;
      svPaidTableFree(id);
    };
  }
  try { lucide.createIcons(); } catch (_) {}
  const watch = new MutationObserver(() => {
    if (modal.classList.contains('is-open')) return;
    watch.disconnect();
    svPaidModalReset();
  });
  watch.observe(modal, { attributes: true, attributeFilter: ['class'] });
}
document.addEventListener('kiwi-serveur-paid-stay', (e) => {   // demandé par le noyau (service-runtime.js) au toucher d'une table réglée
  const d = e.detail;
  if (!d || d.out) return;
  svPaidTableOpen(d.id);
  d.out = true;
});
