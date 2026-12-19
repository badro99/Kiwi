/* assets/admin/console-period.js · la période du portefeuille clients (kiwi-admin.html).
   « CA du jour » ne disait que la journée en cours : le matin, tout le monde est à zéro. Une
   rangée de choix (hier, la semaine, le mois, l'année, des dates) change les colonnes CA et
   Ventes, le tri et le total. Le serveur compte la période dans la même lecture que la journée
   (admin/_period.js). Chaque ligne porte la période de ses chiffres : tant que les
   nouveaux ne sont pas arrivés elle affiche « … », jamais les anciens sous le nouveau titre.
   Chargée entre console-kit.js et console.js ; sa seule sortie est kit.period. */
(function(){
  'use strict';
  var kit = window.KiwiAdminConsoleKit, h = kit.h, clear = kit.clear, fmt = kit.fmt;
  var CHOICES = [
    ['today', 'Aujourd’hui', 'CA du jour'], ['yesterday', 'Hier', 'CA d’hier'],
    ['week', 'Cette semaine', 'CA de la semaine'], ['month', 'Ce mois', 'CA du mois'],
    ['lastmonth', 'Mois dernier', 'CA du mois dernier'], ['year', 'Cette année', 'CA de l’année'],
    ['custom', 'Choisir des dates', 'CA de la période']];
  var now = { key:'today', from:'', to:'' }, shown = { from:'', to:'' }, listener = null, buttons = {}, dates, total, pick;
  function same(){ return now.key + '|' + now.from + '|' + now.to; }
  function id(){ return now.key === 'custom' ? 'custom:' + now.from + ':' + now.to : now.key; }
  function query(){
    if (now.key === 'today') return '';
    return '?period=' + now.key + (now.key === 'custom' ? '&from=' + now.from + '&to=' + now.to : '');
  }
  /* Une réponse partie avant le dernier clic n'est pas pour cet écran : null. */
  function take(r){
    var got = (r.period && r.period.id) || 'today';
    (r.clients || []).forEach(function(c){ c.period_id = got; });
    if (got !== id()) return null;
    if (r.period) shown = { from:r.period.from, to:r.period.to };
    return r.clients || [];
  }
  /* La démo locale n'a pas d'historique : la période y est un multiple fixe du jour. */
  var DEMO = { today:1, yesterday:1.1, week:5.2, month:17, lastmonth:26, year:290, custom:7 };
  function demo(rows){
    rows.forEach(function(c){ c.period_id = id(); c.period_amount = Math.round((c.today_amount || 0) * DEMO[now.key]);
      c.period_count = Math.round((c.today_count || 0) * DEMO[now.key]); });
    return rows;
  }
  function value(c, name){
    if (now.key === 'today') return c['today_' + name] || 0;
    return c.period_id === id() ? (c['period_' + name] || 0) : null;
  }
  function amount(c){ return value(c, 'amount'); }
  function count(c){ return value(c, 'count'); }
  function sum(rows, read){ return rows.reduce(function(s, c){ var v = read(c); return s == null || v == null ? null : s + v; }, 0); }
  function money(v){ return v == null ? '…' : fmt(v) + ' MAD'; }
  function number(v){ return v == null ? '…' : String(v); }

  function day(iso){
    var lang = window.KiwiAdminI18n.lang, locale = lang === 'ar' ? 'ar-MA-u-nu-latn' : lang === 'en' ? 'en-GB' : 'fr-FR';
    return new Date(iso + 'T12:00:00Z').toLocaleDateString(locale, { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
  }
  function paint(){
    Object.keys(buttons).forEach(function(k){ buttons[k].classList.toggle('on', k === now.key); buttons[k].setAttribute('aria-pressed', String(k === now.key)); });
    pick.value = now.key; dates.hidden = now.key !== 'custom';
    document.getElementById('cli-ca').textContent = window.KiwiAdminI18n.text(CHOICES.filter(function(c){ return c[0] === now.key; })[0][2]);
  }
  /* Le total des établissements réels affichés : il suit le filtre et la recherche. */
  function summary(rows){
    if (!total) return;
    var a = sum(rows, amount), n = sum(rows, count), span = '';
    if (a != null && now.key !== 'today' && shown.from) span = shown.from === shown.to ? day(shown.from) : day(shown.from) + ' – ' + day(shown.to);
    clear(total);
    total.appendChild(h('strong', { 'data-admin-raw':'1' }, money(a)));
    total.appendChild(h('span', null, h('span', { 'data-admin-raw':'1' }, number(n)), ' ', n === 1 ? 'vente' : 'ventes'));
    if (span) total.appendChild(h('span', { class:'crm-period-span', 'data-admin-raw':'1' }, span));
  }
  async function go(next){
    var before = now; now = next;
    if (same() === [before.key, before.from, before.to].join('|')) return;
    var mine = same(); paint();
    try { await listener(); }
    catch(_){
      if (same() !== mine) return;
      now = before; paint(); kit.notify('Chiffres indisponibles pour cette période. Réessayez.');
      try { await listener(); } catch(_e){ /* la relecture automatique reprendra */ }
    }
  }
  function field(text, name){
    var input = h('input', { type:'date', 'aria-label':text });
    input.addEventListener('change', function(){
      var a = dates.querySelector('[data-from]').value, b = dates.querySelector('[data-to]').value;
      if (a && b) go({ key:'custom', from:a < b ? a : b, to:a < b ? b : a });
    });
    input.setAttribute(name, '');
    return h('label', null, h('span', null, text), input);
  }
  /* `load` relit la liste pour la période courante et la redessine ; il lève si le serveur refuse. */
  function mount(load){
    listener = load;
    var host = document.getElementById('crm-period'); if (!host) return;
    var row = h('div', { class:'crm-filter', role:'group', 'aria-label':'Période du chiffre d’affaires' });
    CHOICES.forEach(function(c){
      buttons[c[0]] = h('button', { type:'button', 'data-period':c[0], onClick:function(){
        if (c[0] !== 'custom') return void go({ key:c[0], from:'', to:'' });
        if (now.key === 'custom') return;
        /* On part des dates déjà à l'écran, sinon du jour. */
        var d = new Date(), today = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        var a = now.key !== 'today' && shown.from || today, b = now.key !== 'today' && shown.to || today;
        dates.querySelector('[data-from]').value = a; dates.querySelector('[data-to]').value = b;
        go({ key:'custom', from:a, to:b });
      } }, c[1]);
      row.appendChild(buttons[c[0]]);
    });
    dates = h('div', { class:'crm-period-dates' }, field('Du', 'data-from'), field('Au', 'data-to'));
    total = h('p', { class:'crm-period-total', 'aria-live':'polite' });
    /* Au téléphone, sept choix ne tiennent pas en ligne : le même réglage, dans un choix natif. */
    pick = h('select', { class:'crm-sort crm-period-pick', 'aria-label':'Période du chiffre d’affaires' });
    CHOICES.forEach(function(c){ pick.appendChild(h('option', { value:c[0] }, c[1])); });
    pick.addEventListener('change', function(){ buttons[pick.value].click(); });
    host.appendChild(pick); host.appendChild(row); host.appendChild(dates); host.appendChild(total);
    paint();
  }
  kit.period = { query:query, take:take, demo:demo, amount:amount, count:count, sum:sum, money:money, number:number, summary:summary, mount:mount };
})();
