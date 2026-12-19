/* assets/admin/console-dossier.js · la console opérateur, seconde moitié : la fiche commerciale,
   les modules, l'historique, les ventes de test, le compte et ses adresses, puis le câblage des
   contrôles et le démarrage. Tiré tel quel du script en ligne de kiwi-admin.html ; chargé juste
   après assets/admin/console.js, dont il reprend l'état partagé (shared) et les outils par
   window.KiwiAdminConsoleCore. Voir l'en-tête de console.js. */
(function(){
  'use strict';
  var core = window.KiwiAdminConsoleCore, shared = core.shared, period = window.KiwiAdminConsoleKit.period;
  var store = core.store, ANNUAL_PRICE = core.ANNUAL_PRICE, TIER_PRICE = core.TIER_PRICE,
    fmt = core.fmt, agreedUnit = core.agreedUnit, agreedMonthly = core.agreedMonthly,
    planName = core.planName, notify = core.notify, renderClients = core.renderClients,
    renderOverview = core.renderOverview, refused = core.refused, isoToday = core.isoToday,
    addDaysIso = core.addDaysIso, addCycleIso = core.addCycleIso, renderTypeRow = core.renderTypeRow,
    clear = core.clear, h = core.h, modulesForType = core.modulesForType, api = core.api,
    CORE_MODULES = core.CORE_MODULES, CAISSE_MODES = core.CAISSE_MODES,
    CAISSE_ACTIONS = core.CAISSE_ACTIONS, ADDON_MODULES = core.ADDON_MODULES,
    VERTICAL_MODULES = core.VERTICAL_MODULES, OPTIN_MODULES = core.OPTIN_MODULES,
    MOCK_REASONS = core.MOCK_REASONS, ago = core.ago, renderPins = core.renderPins,
    deselect = core.deselect, renderHealth = core.renderHealth, MOCK_ALLOWED = core.MOCK_ALLOWED,
    renderMode = core.renderMode, renderUnavailable = core.renderUnavailable,
    renderAttendanceLink = core.renderAttendanceLink, select = core.select,
    openDashboard = core.openDashboard;
  /* Les rendus que la première moitié appelle : posés avant le démarrage (déclarations hissées). */
  core.later.renderFeatures = renderFeatures;
  core.later.renderBiz = renderBiz;
  core.later.renderAudit = renderAudit;
  core.later.renderTestSales = renderTestSales;
  core.later.renderAccount = renderAccount;
  core.later.fresh = fresh;

  /* Un module a un état, et cet état a une origine. Les deux se lisent :
   *   ACTIVÉ / DÉSACTIVÉ — ce que le client voit, aujourd'hui, dans son app ;
   *   « réglé pour ce client » / « valeur par défaut » — d'où vient la valeur.
   * La distinction n'est pas cosmétique. Un établissement créé après juillet 2026
   * naît avec Terminaux, Conformité, Réservations, Dépenses et Order Pro coupés
   * (functions/api/config.js › NEW_STORE_FEATURES) ; un client d'avant garde tout
   * ce qu'il avait. Sans cette ligne, un opérateur ne peut pas distinguer « on a
   * décidé de le couper pour lui » de « il ne l'a jamais eu ».
   *
   * Il n'y a PAS d'héritage de compte ni de restriction par offre dans le
   * produit : un module appartient à un établissement, et le plan enregistré ne
   * ferme aucune porte. Aucun état n'est donc inventé pour eux — mieux vaut un
   * panneau qui dit vrai qu'un panneau complet et faux. */
  /* ── La fiche commerciale ──────────────────────────────────────────────────
     Ville et abonnement convenu. Deux renseignements que seuls nous avons, et
     que rien dans la base ne portait — d'où une vue d'ensemble incapable de
     situer le parc ou de totaliser nos revenus tant qu'ils ne sont pas saisis.
     Enregistrer passe par /api/admin/config, donc par le code opérateur nommé :
     ce sont nos chiffres commerciaux, pas un réglage d'affichage. */
  async function renderBiz(){
    var target = shared.selected;
    var city = document.getElementById('biz-city');
    var mrr = document.getElementById('biz-mrr');
    var planSel = document.getElementById('biz-plan');
    var save = document.getElementById('biz-save');
    var state = document.getElementById('biz-state');
    var hint = document.getElementById('biz-hint');
    var err = document.getElementById('biz-err');
    var kind = document.getElementById('biz-kind');
    var cycle = document.getElementById('biz-cycle');
    var subStart = document.getElementById('biz-sub-start');
    var subEnd = document.getElementById('biz-sub-end');
    var trialDays = document.getElementById('biz-trial-days');
    var trialStart = document.getElementById('biz-trial-start');
    var trialEnd = document.getElementById('biz-trial-end');
    if (!city || !mrr || !save || !shared.selected) return;
    err.textContent = '';

    var b;
    try { b = await store.biz(target.merchant); }
    catch (_) { if(shared.selected===target){err.textContent='Fiche indisponible. Réessayez avant de modifier les conditions.';save.disabled=true;}return; }
    if (shared.selected !== target) return;

    city.value = b.city || '';
    mrr.value = (b.mrr == null ? '' : String(b.mrr));
    if (planSel) planSel.value = (shared.selected.plan || '').toLowerCase();
    kind.value = b.subscriptionKind || 'paid';
    cycle.value = b.billingCycle || 'monthly';
    subStart.value = b.subscriptionStart || '';
    subEnd.value = b.subscriptionEnd || '';
    trialDays.value = String(b.trialDays || 15);
    trialStart.value = b.trialStart || '';
    trialEnd.value = b.trialEnd || '';
    syncLifecycleFields();
    syncAgreedLabel();

    var noColumn = b.columns && b.columns.city === false;
    var readOnly = shared.SENIOR === false;
    city.disabled = mrr.disabled = save.disabled = noColumn || readOnly;
    if (planSel) planSel.disabled = readOnly;
    [kind,cycle,subStart,subEnd,trialDays,trialStart,trialEnd].forEach(function(el){el.disabled=noColumn||readOnly;});

    var plan = (shared.selected.plan || '').toLowerCase();
    var listed = (b.billingCycle === 'annual' && ANNUAL_PRICE[plan]) || TIER_PRICE[plan] || null;
    var vCount = shared.selected.account_venues || 1;
    var vText = vCount > 1 ? (' · ' + window.KiwiAdminI18n.text(vCount + ' établissements')) : '';
    state.textContent = (b.city
      ? (b.city + (b.mrr != null ? ' · ' + window.KiwiAdminI18n.text(fmt(b.mrr) + agreedUnit(b.billingCycle))
          + (b.billingCycle === 'annual' && b.mrr > 0 ? ' · ' + window.KiwiAdminI18n.text('≈ ' + fmt(agreedMonthly(b.mrr, 'annual')) + ' MAD/mois') : '') : ''))
      : window.KiwiAdminI18n.text('ville non renseignée')) + vText;
    if (shared.selected.signup_summary) state.textContent += ' · ' + window.KiwiAdminI18n.text('Installation') + ' : ' + shared.selected.signup_summary;
    if (shared.selected.requested_plan) state.textContent += ' · ' + window.KiwiAdminI18n.text('Offre demandée') + ' : ' + shared.selected.requested_plan + (shared.selected.requested_period ? ' · ' + window.KiwiAdminI18n.text(shared.selected.requested_period === 'annual' ? 'Annuel' : 'Mensuel') : '') + ' · ' + window.KiwiAdminI18n.text('À confirmer');

    if (noColumn || (b.columns && b.columns.lifecycle === false)){
      hint.textContent = 'La fiche commerciale n’est pas encore disponible sur cet environnement. Une mise à niveau technique est nécessaire ; aucune donnée client n’a été modifiée.';
    } else if (readOnly){
      hint.textContent = 'Lecture seule : modifier la fiche commerciale demande un code opérateur personnel, pas l’accès équipe partagé.';
    } else if (vCount > 1 && !plan) {
      hint.textContent = 'Compte multi-établissements (' + vCount + ' établissements actifs) sans offre explicite. Définir son offre pour formaliser son statut multi-sites.';
    } else if (listed){
      hint.textContent = 'La ville alimente le classement de la vue d’ensemble ; sans elle l’établissement y est compté « non situé », jamais rangé ailleurs. ' +
        'Le montant est facultatif · laissé vide, le tarif du palier ' + planName(plan) + ' (' + fmt(listed) + ' MAD/mois) s’applique. Renseigné, il l’emporte : c’est là qu’on inscrit une remise.' +
        (b.billingCycle === 'annual' ? ' ' + window.KiwiAdminI18n.text('En facturation annuelle, le montant saisi est le total par an.') : '');
    } else {
      hint.textContent = 'La ville alimente le classement de la vue d’ensemble ; sans elle l’établissement y est compté « non situé ». ' +
        (plan === 'ultimate'
          ? 'Ultimate est sur devis et n’a pas de tarif public : sans montant saisi, cet établissement est compté « sans tarif » dans le MRR, et non pas zéro.'
          : 'Aucun palier tarifé n’est posé sur cet établissement : sans montant saisi, il est compté « sans tarif » dans le MRR, et non pas zéro.');
    }
  }

  async function saveBiz(){
    if (!shared.selected) return;
    var target = shared.selected;
    var city = document.getElementById('biz-city');
    var mrr = document.getElementById('biz-mrr');
    var planSel = document.getElementById('biz-plan');
    var err = document.getElementById('biz-err');
    var kind = document.getElementById('biz-kind').value;
    var cycle = document.getElementById('biz-cycle').value;
    var lifecycle = {
      subscriptionKind:kind, billingCycle:cycle,
      subscriptionStart:document.getElementById('biz-sub-start').value,
      subscriptionEnd:document.getElementById('biz-sub-end').value,
      trialDays:Number(document.getElementById('biz-trial-days').value || 15),
      trialStart:document.getElementById('biz-trial-start').value,
      trialEnd:document.getElementById('biz-trial-end').value
    };
    err.textContent = '';
    var raw = mrr.value.trim();
    var amount = raw === '' ? null : Number(raw);
    var nextPlan = planSel ? planSel.value.trim() : (shared.selected.plan || '');
    if (amount != null && (!isFinite(amount) || amount < 0)){
      err.textContent = 'Montant invalide.'; return;
    }
    if (kind === 'paid' && (!lifecycle.subscriptionStart || !lifecycle.subscriptionEnd || lifecycle.subscriptionEnd < lifecycle.subscriptionStart)){
      err.textContent = 'Choisissez des dates valides pour l’abonnement.'; return;
    }
    if (kind === 'trial' && (!lifecycle.trialStart || !lifecycle.trialEnd || lifecycle.trialEnd < lifecycle.trialStart)){
      err.textContent = 'Choisissez des dates valides pour la période d’essai.'; return;
    }
    var save = document.getElementById('biz-save');
    if (save.disabled) return;
    save.disabled = true;
    try {
      var r = await store.setBiz(target.merchant, city.value.trim(), amount, nextPlan, lifecycle);
      if(shared.selected!==target)return;
      /* Une base sans les colonnes accepte l'enregistrement des MODULES et
         laisse tomber la ville. Le dire : « enregistré » sur un geste à moitié
         fait est le mensonge le plus coûteux d'une console d'assistance. */
      if (r && r.columns && r.columns.city === false){
        err.textContent = 'Modules enregistrés, mais la ville et le montant n’ont PAS été retenus : les colonnes manquent sur cette base.';
        return;
      }
      shared.selected.city = city.value.trim();
      shared.selected.plan = nextPlan;
      shared.selected.subscription_kind=kind; shared.selected.billing_cycle=cycle;
      shared.selected.subscription_start=lifecycle.subscriptionStart; shared.selected.subscription_end=lifecycle.subscriptionEnd;
      shared.selected.trial_start=lifecycle.trialStart; shared.selected.trial_end=lifecycle.trialEnd; shared.selected.trial_days=lifecycle.trialDays;
      // Commercial terms never silently activate an establishment.
      notify('Fiche commerciale enregistrée.');
      await Promise.all([renderBiz(), renderClients(), renderOverview()]);
    } catch (e) {
      err.textContent = (e && e.body && e.body.error === 'operator-code-required')
        ? 'Code opérateur personnel requis.'
        : refused(e);
    } finally { if (shared.selected === target) save.disabled = false; }
  }

  function syncAgreedLabel(){
    var annual = document.getElementById('biz-cycle').value === 'annual';
    document.getElementById('biz-mrr').setAttribute('aria-label', window.KiwiAdminI18n.text(annual
      ? 'Abonnement annuel convenu en dirhams' : 'Abonnement mensuel convenu en dirhams'));
  }
  function syncLifecycleFields(){
    var trial=document.getElementById('biz-kind').value==='trial';
    ['biz-cycle-label','biz-sub-start-label','biz-sub-end-label'].forEach(function(id){document.getElementById(id).hidden=trial;});
    ['biz-trial-days-label','biz-trial-start-label','biz-trial-end-label'].forEach(function(id){document.getElementById(id).hidden=!trial;});
  }

  document.getElementById('biz-kind').addEventListener('change', function(){
    syncLifecycleFields();
    if(this.value==='trial'&&!document.getElementById('biz-trial-start').value) document.getElementById('biz-trial-start').value=isoToday();
    document.getElementById('biz-trial-end').value=addDaysIso(document.getElementById('biz-trial-start').value,document.getElementById('biz-trial-days').value);
  });
  function refreshSubscriptionEnd(){
    document.getElementById('biz-sub-end').value=addCycleIso(document.getElementById('biz-sub-start').value,document.getElementById('biz-cycle').value);
  }
  function refreshTrialEnd(){
    document.getElementById('biz-trial-end').value=addDaysIso(document.getElementById('biz-trial-start').value,document.getElementById('biz-trial-days').value);
  }
  document.getElementById('biz-sub-start').addEventListener('change',refreshSubscriptionEnd);
  document.getElementById('biz-cycle').addEventListener('change',refreshSubscriptionEnd);
  document.getElementById('biz-cycle').addEventListener('change',syncAgreedLabel);
  document.getElementById('biz-trial-start').addEventListener('change',refreshTrialEnd);
  document.getElementById('biz-trial-days').addEventListener('change',refreshTrialEnd);

  function featState(feats, mod, type, merchant){
    var explicit = Object.prototype.hasOwnProperty.call(feats, mod.key);
    // Module standard : clé absente ⇒ ALLUMÉ. Option payante (mod.off) : l'inverse.
    // `onFor` : métiers où une option éteinte par défaut est déjà allumée
    // (le crédit client de la Maison, assets/retail-avance.js › retailModes).
    // `onForMerchants` : commerces précis (tableStaysPaid pour Browse,
    // functions/api/_paid-stay.js tient la même liste).
    var offByDefault = mod.off && !((mod.onFor || []).indexOf(type) >= 0)
      && !((mod.onForMerchants || []).indexOf(String(merchant || '').toLowerCase()) >= 0);
    var on = offByDefault ? feats[mod.key] === true : feats[mod.key] !== false;
    return { on:on, explicit:explicit };
  }

  var featuresRenderGeneration = 0;
  async function renderFeatures(){
    var target = shared.selected;
    var generation = ++featuresRenderGeneration;
    renderTypeRow();
    var wrap = document.getElementById('feat-list'); clear(wrap);
    if(!target)return;
    var feats;
    try { feats = await store.config(target.merchant); }
    catch(_){if(shared.selected===target && generation===featuresRenderGeneration)wrap.appendChild(h('p',{class:'empty'},'Configuration indisponible. Aucune modification possible.'));return;}
    if (shared.selected !== target || generation !== featuresRenderGeneration) return;
    modulesForType(shared.selected.type).forEach(function(grp){
      if (!grp.items.length) return;
      wrap.appendChild(h('p', { class:'sub featgrp' }, grp.title));
      grp.items.forEach(function(mod){
        var st = featState(feats, mod, shared.selected.type, target.merchant);
        var pill = h('span', { class:'fst' + (st.on ? ' on' : '') }, st.on ? 'Activé' : 'Désactivé');
        var sw = h('button', { class:'sw', role:'switch', disabled:shared.SENIOR === false,
          'aria-checked': st.on ? 'true':'false', 'aria-label':mod.label });
        sw.addEventListener('click', async function(){
          if(shared.selected!==target)return;
          sw.disabled=true; pill.textContent='Enregistrement…';
          try {
            var snapshot = shared.LIVE ? await api('/config?merchant='+encodeURIComponent(target.merchant)) : null;
            var cur = snapshot ? snapshot.features : await store.config(target.merchant);
            if(shared.selected!==target)return;
            // Preserve the operator's visible intent even if another device
            // changed this flag before the fresh revision was read.
            var next = sw.getAttribute('aria-checked') !== 'true';
            cur[mod.key] = next;
            if(shared.LIVE) await api('/config',{method:'PATCH',body:JSON.stringify({merchant:target.merchant,feature:mod.key,enabled:next,revision:snapshot.revision})});
            else await store.setConfig(target.merchant, cur, target.plan || '');
            if(shared.selected!==target)return;
            sw.setAttribute('aria-checked', next ? 'true':'false');
            pill.className = 'fst' + (next ? ' on' : '');
            pill.textContent = next ? 'Activé' : 'Désactivé';
            src.textContent = 'Enregistré · appliqué au prochain chargement';
            renderAudit();
          } catch(error){ if(shared.selected===target){pill.textContent=sw.getAttribute('aria-checked')==='true'?'Activé':'Désactivé';src.setAttribute('role','alert');src.textContent=refused(error);} }
          finally {sw.disabled=false;}
        });
        var src = h('small', { class:'fsrc' }, st.explicit ? 'réglé pour ce client' : 'valeur par défaut');
        var label = h('span', { class:'fl' }, mod.label,
          mod.hint ? h('small', { class:'fh' }, mod.hint) : null, src);
        wrap.appendChild(h('div', { class:'feat' + (mod.off ? ' addon' : '') }, label, pill, sw));
      });
    });
  }

  // Libellé lisible d'une clé de module, quel que soit le métier du client — le
  // journal peut contenir une clé d'un vertical que ce client n'a plus.
  function moduleLabel(key){
    var all = [CORE_MODULES, CAISSE_MODES, CAISSE_ACTIONS, ADDON_MODULES];
    Object.keys(VERTICAL_MODULES).forEach(function(k){ all.push(VERTICAL_MODULES[k]); });
    Object.keys(OPTIN_MODULES).forEach(function(k){ all.push(OPTIN_MODULES[k]); });
    for (var i=0;i<all.length;i++) for (var j=0;j<all[i].length;j++)
      if (all[i][j].key === key) return all[i][j].label;
    return key;
  }

  /* L'historique administratif — modules, ventes de test, adresses, envois de
     réinitialisation, dans une seule liste triée par l'horloge. Trois tables
     côté serveur (functions/api/admin/audit.js les fusionne) mais une seule
     histoire : ce que Kiwi a fait au compte de ce client. Chercher « ce qui
     s'est passé chez eux en juillet » ne doit pas demander trois écrans.

     Rien n'est jamais retiré d'ici, pas même quand le geste est défait : « sortie
     le 12, remise le 14 » est exactement ce qu'un litige demande. */
  function auditLine(r){
    if (r.kind === 'sale'){
      var out = r.action === 'void';
      return {
        cls: out ? 'ab cut' : 'ab on',
        tag: out ? 'Vente sortie' : 'Vente remise',
        what: fmt(r.amount) + ' MAD' + (r.ref ? ' · ' + r.ref : '') +
              (r.sale_ts ? ' du ' + new Date(r.sale_ts).toLocaleDateString('fr-FR') : ''),
        why: (r.reason ? (MOCK_REASONS[r.reason] || r.reason) : '') + (r.note ? ' · ' + r.note : ''),
      };
    }
    if (r.kind === 'account'){
      var d = {};
      try { d = JSON.parse(r.detail || '{}') || {}; } catch(_){}
      if (r.action === 'reset'){
        return {
          cls:'ab acct',
          tag: d.completed ? 'Mot de passe changé' : 'Lien envoyé',
          what: d.completed ? 'par le client' : (r.next || 'adresse du compte'),
          why: d.completed ? '' : (d.delivery && d.delivery.indexOf('failed') === 0
                ? 'envoi en échec (' + d.delivery.slice(7) + ')' : ''),
        };
      }
      var lbl = { email:'Connexion', 'email-revert':'Connexion rétablie', contact:'Contact', billing:'Facturation' };
      var del = (d.delivery || {});
      var bad = [];
      if (del.old && del.old.indexOf('failed') === 0) bad.push('ancienne');
      if (del.new && del.new.indexOf('failed') === 0) bad.push('nouvelle');
      return {
        cls:'ab acct',
        tag: lbl[r.action] || 'Adresse',
        what: (r.prev || '·') + ' → ' + (r.next || '·'),
        why: (r.reason || '') + (bad.length ? ' · avis non délivré (' + bad.join(', ') + ')' : ''),
      };
    }
    var on = !!r.enabled;
    return { cls: on ? 'ab on' : 'ab cut', tag: on ? 'Module activé' : 'Module coupé',
             what: moduleLabel(r.feature), why:'' };
  }

  async function renderAudit(){
    var wrap = document.getElementById('aud-list'); if (!wrap) return;
    var tok = fresh('aud');
    clear(wrap);
    var rows = await store.audit(shared.selected.merchant);
    if (stale('aud', tok)) return;
    var count = document.getElementById('aud-count');
    if (count) count.textContent = rows.length ? rows.length + ' entrée' + (rows.length === 1 ? '' : 's') : '';
    if (!rows.length) {
      wrap.appendChild(h('p', { class:'empty' },
        'Aucun geste enregistré pour ' + (shared.selected.business || shared.selected.merchant) + '.'));
      return;
    }
    rows.forEach(function(r){
      var L = auditLine(r);
      wrap.appendChild(h('div', { class:'aud-row' },
        h('span', { class:L.cls }, L.tag),
        h('span', { class:'aw' }, h('b', null, L.what), ' · ', r.actor || 'equipe'),
        h('span', { class:'at' }, ago(r.ts)),
        L.why ? h('span', { class:'aud-why' }, L.why) : null
      ));
    });
  }

  /* ═══════════════ VENTES DE TEST ═══════════════
   * Trois écrans, dans cet ordre, et l'ordre est le garde-fou :
   *   la LISTE (on cherche, on ouvre le ticket, on coche),
   *   les CONSÉQUENCES (ce que ça retire, ce que ça ne retire pas, ce qui bloque),
   *   la CONFIRMATION (le motif, écrit, puis le bouton).
   * On ne peut pas sauter le deuxième : le bouton de la liste n'annule rien, il
   * demande l'aperçu au serveur. */
  shared.tsRows = [];        // le dernier résultat de recherche
  shared.tsSel = {};         // id -> 1, la sélection en cours
  shared.tsOpen = '';        // le ticket déplié

  /* Un jeton par panneau rechargeable. Confirmer une sortie déclenche DEUX
     rendus (la liste, puis le journal) pendant qu'un rendu précédent est encore
     en vol : le retardataire vidait le conteneur, puis écrivait par-dessus le
     plus récent. Observé pour de vrai — juste après une annulation, l'historique
     s'affichait vide alors que le serveur renvoyait deux lignes. Un panneau vide
     à la seconde où l'on vient d'agir se lit comme « ça n'a rien enregistré »,
     ce qui est exactement le contraire de la vérité. Le rendu périmé s'arrête
     donc avant de toucher au DOM. */
  var renderToken = { ts: 0, aud: 0, acct: 0 };
  function fresh(k) { return ++renderToken[k]; }
  function stale(k, t) { return renderToken[k] !== t; }

  function dayMs(v, end){
    if (!v) return '';
    var d = new Date(v + (end ? 'T23:59:59.999' : 'T00:00:00'));
    return isNaN(d) ? '' : d.getTime();
  }
  function stamp(ts){
    if (!ts) return '·';
    var d = new Date(ts);
    return d.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) + ' ' +
           String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  }
  var METHOD_FR = { cash:'Espèces', card:'Carte', tap:'Kiwi Tap', qr:'QR', wallet:'Wallet', split:'Partagée' };

  /* Le bandeau qui explique pourquoi on ne peut pas agir. Rendu dans les deux
     panneaux : un opérateur entré par l'accès équipe VOIT tout et n'écrit rien. */
  function lockNote(host){
    clear(host);
    if (shared.SENIOR !== false) return false;
    host.appendChild(h('div', { class:'lock-note' },
      h('span', null, '⚠'),
      h('span', null, h('b', null, 'Lecture seule. '),
        'Ces gestes engagent les livres et les accès d’un client, donc ils doivent porter un nom : ils demandent un ',
        h('b', null, 'code opérateur'), ' personnel, pas l’accès équipe partagé. Créez-vous un code dans « Opérateurs » ci-dessous, puis rouvrez la console avec.')));
    return true;
  }

  function tsFilters(){
    return {
      q: document.getElementById('ts-q').value.trim(),
      from: dayMs(document.getElementById('ts-from').value, false),
      to: dayMs(document.getElementById('ts-to').value, true),
      min: document.getElementById('ts-min').value.trim(),
      max: document.getElementById('ts-max').value.trim(),
      method: document.getElementById('ts-method').value,
      state: document.getElementById('ts-state').value,
    };
  }

  async function renderTestSales(){
    if (!shared.selected) return;
    var tok = fresh('ts');
    lockNote(document.getElementById('ts-lock'));
    var list = document.getElementById('ts-list');
    var err = document.getElementById('ts-err');
    err.textContent = '';
    clear(list);
    clear(document.getElementById('ts-impact'));
    list.appendChild(h('p', { class:'empty', style:'padding:12px' }, 'Recherche…'));

    var data;
    try { data = await store.sales(shared.selected.merchant, tsFilters()); }
    catch(e){
      if (stale('ts', tok)) return;
      clear(list);
      list.appendChild(h('p', { class:'empty', style:'padding:12px' }, 'Lecture impossible.'));
      err.textContent = (e && e.body && e.body.error) === 'migration-needed'
        ? 'Base pas encore migrée : relancez schema.sql pour activer les ventes de test.'
        : 'Échec de la recherche.';
      return;
    }
    if (stale('ts', tok)) return;
    shared.tsRows = (data && data.sales) || [];
    document.getElementById('ts-count').textContent =
      shared.tsRows.length + ' opération' + (shared.tsRows.length === 1 ? '' : 's') + (data && data.truncated ? ' (affinez la recherche)' : '');
    if (data && data.migration === 'needed'){
      err.textContent = 'Base pas encore migrée : la recherche fonctionne, l’annulation non. Relancez schema.sql.';
    }
    /* Une sélection qui survit à une recherche pointerait vers des lignes que
       l'opérateur ne voit plus — c'est exactement comme ça qu'on sort la
       mauvaise vente. Elle repart de zéro à chaque résultat. */
    shared.tsSel = {}; shared.tsOpen = '';
    clear(list);
    if (!shared.tsRows.length){
      list.appendChild(h('p', { class:'empty', style:'padding:12px' }, 'Aucune vente pour ces critères.'));
      renderTsBar();
      return;
    }
    shared.tsRows.forEach(function(s){ list.appendChild(tsRow(s)); });
    renderTsBar();
  }

  function tsRow(s){
    var voided = !!s.void_ts;
    var refunded = Number(s.amount) < 0;
    var box = h('input', { type:'checkbox', 'aria-label':'Sélectionner la vente ' + (s.ref || s.id) });
    box.disabled = refunded;
    box.checked = !!shared.tsSel[s.id];
    box.addEventListener('click', function(e){
      e.stopPropagation();
      if (box.checked) shared.tsSel[s.id] = 1; else delete shared.tsSel[s.id];
      row.className = 'tsrow' + (box.checked ? ' on' : '') + (voided ? ' void' : '');
      renderTsBar();
    });
    var row = h('div', { class:'tsrow' + (shared.tsSel[s.id] ? ' on' : '') + (voided ? ' void' : '') },
      box,
      h('span', { class:'ts-when' }, stamp(s.ts)),
      h('span', { class:'ts-amt' }, fmt(s.amount) + ' MAD'),
      h('span', { class:'ts-ref' }, METHOD_FR[s.method] || s.method || '·'),
      h('span', { class:'ts-lbl', 'data-admin-raw':'' }, s.label || '·',
        refunded ? h('span', { class:'vpill', style:'margin-left:8px' }, 'remboursement')
          : (s.returnish ? h('span', { class:'vpill', style:'margin-left:8px' }, 'retour ?') : null)),
      voided ? h('span', { class:'vpill' }, 'sortie') : h('span', { class:'ts-ref' }, s.ref || ''));
    /* Cliquer la LIGNE ouvre le ticket ; cliquer la case sélectionne. Deux
       gestes distincts exprès : « ouvrir la transaction complète avant d'agir »
       ne doit pas coûter une sélection accidentelle. */
    row.addEventListener('click', function(){
      shared.tsOpen = (shared.tsOpen === s.id) ? '' : s.id;
      var list = document.getElementById('ts-list');
      var scroll = list.scrollTop;
      clear(list); shared.tsRows.forEach(function(x){ list.appendChild(tsRow(x)); });
      list.scrollTop = scroll;
    });
    if (shared.tsOpen === s.id){
      var det = h('div', { class:'ts-detail' });
      if (s.lines && s.lines.length){
        s.lines.forEach(function(l){
          det.appendChild(h('div', { class:'l' },
            h('span', { class:'q' }, '×' + l.qty), h('b', null, l.name || 'Article'),
            l.cat ? h('span', null, l.cat) : null,
            h('span', { class:'q' }, fmt(l.total) + ' MAD')));
        });
      } else {
        /* Panier absent ≠ panier vide. Une vente d'avant la colonne `lines`, un
           lien de paiement, un folio d'hôtel n'en ont jamais eu. */
        det.appendChild(h('p', { class:'empty', style:'padding:0' }, 'Aucun détail de panier enregistré pour cette vente.'));
      }
      det.appendChild(h('div', { class:'meta' },
        'id ' + s.id + (s.ref ? '  ·  ticket ' + s.ref : '') + '  ·  ' + new Date(s.ts).toLocaleString('fr-FR')));
      if (voided){
        det.appendChild(h('div', { class:'meta' },
          'Sortie des livres le ' + new Date(s.void_ts).toLocaleString('fr-FR') +
          (s.void_actor ? ' par ' + s.void_actor : '') +
          (s.void_reason ? ' · ' + (MOCK_REASONS[s.void_reason] || s.void_reason) : '') +
          (s.void_note ? ' · ' + s.void_note : '')));
      }
      var wrap = h('div', null, row, det);
      return wrap;
    }
    return row;
  }

  function renderTsBar(){
    var bar = document.getElementById('ts-bar');
    var ids = Object.keys(shared.tsSel);
    clear(bar);
    bar.hidden = !ids.length;
    if (!ids.length) return;
    var chosen = shared.tsRows.filter(function(s){ return shared.tsSel[s.id]; });
    var anyLive = chosen.some(function(s){ return !s.void_ts; });
    var allVoid = chosen.every(function(s){ return !!s.void_ts; });
    var total = chosen.reduce(function(a,s){ return a + (s.amount||0); }, 0);
    bar.appendChild(h('span', { class:'n' },
      ids.length + ' vente' + (ids.length === 1 ? '' : 's') + ' · ' + fmt(total) + ' MAD'));
    if (anyLive){
      bar.appendChild(h('button', { class:'mini warn', disabled: shared.SENIOR === false,
        onClick:function(){ openImpact(chosen.map(function(s){ return s.id; }), 'void'); } },
        'Marquer comme ventes de test…'));
    }
    if (allVoid){
      bar.appendChild(h('button', { class:'mini', disabled: shared.SENIOR === false,
        onClick:function(){ openImpact(chosen.map(function(s){ return s.id; }), 'restore'); } },
        'Remettre dans les livres…'));
    }
    bar.appendChild(h('button', { class:'mini ghost', onClick:function(){
      shared.tsSel = {}; renderTestSales();
    } }, 'Tout désélectionner'));
  }

  /* L'écran de conséquences. Il énumère ce qui se corrige tout seul ET ce qui ne
     se corrige pas. Annoncer une reprise qu'on ne fait pas serait pire que ne
     rien annoncer — et l'inverse est vrai aussi, d'où la nuance sur le stock :
     ce n'est pas le serveur qui le rend (sa ligne de vente ne porte pas la
     déclinaison), c'est la caisse qui a encaissé, et seulement tant qu'elle
     tient encore la vente. La fidélité, elle, n'est toujours rattrapée par
     personne : aucune colonne ne relie une vente à une fiche client. */
  async function openImpact(ids, action){
    var host = document.getElementById('ts-impact');
    clear(host);
    host.appendChild(h('p', { class:'empty' }, 'Calcul des conséquences…'));
    var imp;
    try { imp = await store.saleImpact(shared.selected.merchant, ids); }
    catch(e){
      clear(host);
      host.appendChild(h('div', { class:'imp' }, h('div', { class:'box stop' },
        h('p', null, (e && e.body && e.body.error) === 'foreign-sale'
          ? 'Ces ventes n’appartiennent pas à cet établissement. Rien n’a été touché.'
          : 'Impossible de calculer les conséquences. Rien n’a été touché.'))));
      return;
    }
    clear(host);
    var restore = action === 'restore';
    var panel = h('div', { class:'imp' });
    panel.appendChild(h('h4', null, restore
      ? 'Remettre ' + ids.length + ' vente' + (ids.length===1?'':'s') + ' dans les livres'
      : 'Sortir ' + ids.length + ' vente' + (ids.length===1?'':'s') + ' des livres'));
    panel.appendChild(h('p', { class:'lst' }, restore
      ? 'Les montants ci-dessous réintègrent le chiffre d’affaires du client, à l’identique.'
      : 'Voici ce que le client cessera de voir dans ses chiffres, sur tous ses appareils.'));

    var t = imp.totals || {};
    var figs = h('div', { class:'figs' },
      h('div', { class:'fig' }, h('div', { class:'v' }, fmt(t.amount) + ' MAD'), h('div', { class:'k' }, restore ? 'CA rendu' : 'CA retiré')),
      h('div', { class:'fig' }, h('div', { class:'v' }, String(t.count || 0)), h('div', { class:'k' }, 'ventes')),
      h('div', { class:'fig' }, h('div', { class:'v' }, fmt(t.basket) + ' MAD'), h('div', { class:'k' }, 'panier moyen')));
    Object.keys(imp.methods || {}).forEach(function(m){
      figs.appendChild(h('div', { class:'fig' },
        h('div', { class:'v' }, fmt(imp.methods[m]) + ' MAD'),
        h('div', { class:'k' }, METHOD_FR[m] || m)));
    });
    panel.appendChild(figs);

    panel.appendChild(h('p', { class:'lst' },
      h('b', null, 'Se corrige tout seul : '),
      'chiffre d’affaires, nombre de ventes, panier moyen, classement produits, répartition des encaissements, rapport d’une journée non clôturée, exports comptables et réponses de Kiwi AI.'));

    if (!restore && imp.stock && imp.stock.length){
      var st = h('div', { class:'box warn' },
        h('p', null, h('b', null, 'Stock : rendu par la caisse, à vérifier ici. '),
          'Le serveur ne peut pas le rendre lui-même · la ligne de vente porte le nom du produit, pas la déclinaison exacte (couleur × taille) qui a été décrémentée. La CAISSE qui a encaissé, elle, la connaît : elle remet la marchandise en rayon toute seule dès qu’elle apprend le retrait (au plus tard 90 s après, ou au bouton « Rafraîchir »). Ça ne marche que si elle tient encore la vente dans son journal · sept jours · et qu’elle n’a pas été réinstallée depuis. Au-delà, à reprendre à la main :'));
      imp.stock.forEach(function(l){
        st.appendChild(h('p', null, '· ' + l.name + ' × ' + l.qty + (l.cat ? ' (' + l.cat + ')' : '')));
      });
      panel.appendChild(st);
    }
    if (!restore && imp.loyalty){
      panel.appendChild(h('div', { class:'box warn' }, h('p', null,
        h('b', null, 'Fidélité à vérifier. '),
        window.KiwiAdminI18n.text('Ce commerce tient un carnet de ' + imp.loyalty.clients + ' clients.') + ' ' +
        window.KiwiAdminI18n.text('Si cette vente a crédité un client, retirez-lui ' + fmt(imp.loyalty.amount) + ' MAD de dépense et les points correspondants depuis Clients & Marketing.'))));
    }
    (imp.warnings || []).forEach(function(w){
      panel.appendChild(h('div', { class:'box warn' }, h('p', null, w.label)));
    });
    var blocked = !restore && (imp.blockers || []).length;
    if (blocked){
      var bx = h('div', { class:'box stop' },
        h('p', null, h('b', null, 'À lire avant de continuer.')));
      imp.blockers.forEach(function(b){ bx.appendChild(h('p', null, '· ' + b.label)); });
      bx.appendChild(h('p', null, 'Une correction saisie en caisse est souvent le geste juste ici. Si vous continuez malgré tout, la sortie sera inscrite au journal comme forcée.'));
      panel.appendChild(bx);
    }

    var sel = null, note = null;
    if (!restore){
      sel = h('select', { 'aria-label':'Motif' });
      sel.appendChild(h('option', { value:'' }, 'Motif…'));
      Object.keys(imp.reasons || MOCK_REASONS).forEach(function(k){
        sel.appendChild(h('option', { value:k }, (imp.reasons || MOCK_REASONS)[k]));
      });
      note = h('input', { placeholder:'Explication (obligatoire si « Autre »)', 'aria-label':'Explication' });
      panel.appendChild(h('div', { class:'reason' }, sel, note));
    }

    var msg = h('p', { class:'err', role:'alert' });
    var go = h('button', { class:'mini ' + (restore ? '' : 'danger') }, restore
      ? 'Confirmer la remise' : (blocked ? 'Sortir malgré l’avertissement' : 'Confirmer la sortie'));
    go.addEventListener('click', async function(){
      msg.textContent = '';
      var reason = sel ? sel.value : '';
      var txt = note ? note.value.trim() : '';
      if (!restore && !reason){ msg.textContent = 'Choisissez un motif.'; return; }
      if (!restore && reason === 'autre' && txt.length < 3){ msg.textContent = 'Décrivez le motif.'; return; }
      go.disabled = true; go.textContent = 'Enregistrement…';
      try {
        await store.applySales(shared.selected.merchant, ids, action, reason, txt, !!blocked);
        notify(restore ? 'Ventes remises dans les livres.' : 'Ventes sorties des livres, trace conservée.');
        clear(host);
        await renderTestSales();
        renderAudit();
      } catch(e){
        go.disabled = false;
        go.textContent = restore ? 'Confirmer la remise' : 'Confirmer la sortie';
        var code = (e && e.body && e.body.error) || '';
        msg.textContent =
          code === 'operator-code-required' ? 'Il faut un code opérateur personnel pour ce geste.' :
          code === 'foreign-sale' ? 'Ces ventes n’appartiennent pas à cet établissement. Rien n’a été touché.' :
          code === 'already-void' ? 'Déjà sortie des livres.' :
          code === 'migration-needed' ? 'Base pas encore migrée : relancez schema.sql.' :
          code === 'blocked' ? 'Bloqué : relisez les avertissements.' : 'Échec, rien n’a été touché.';
      }
    });
    panel.appendChild(h('div', { class:'acts' }, go,
      h('button', { class:'mini ghost', onClick:function(){ clear(host); } }, 'Annuler'), msg));
    host.appendChild(panel);
    panel.scrollIntoView({ behavior:'smooth', block:'nearest' });
  }

  /* ═══════════════ COMPTE & ADRESSES ═══════════════ */
  var acct = null;

  async function renderAccount(){
    if (!shared.selected) return;
    var tok = fresh('acct');
    lockNote(document.getElementById('acct-lock'));
    var host = document.getElementById('acct-body');
    var err = document.getElementById('acct-err'); err.textContent = '';
    clear(host);
    host.appendChild(h('p', { class:'empty' }, 'Lecture du compte…'));
    var data;
    try { data = await store.account(shared.selected.merchant, shared.selected.email || ''); }
    catch(e){
      if (stale('acct', tok)) return;
      clear(host); host.appendChild(h('p', { class:'empty' }, 'Lecture impossible.')); return;
    }
    if (stale('acct', tok)) return;
    clear(host);
    acct = data && data.account;
    if (!acct){
      document.getElementById('acct-sub').textContent = '';
      host.appendChild(h('p', { class:'empty' },
        'Cet établissement n’est rattaché à aucun compte de connexion · c’est une démo, ou une fiche qu’aucun client n’a encore réclamée.'));
      return;
    }
    document.getElementById('acct-sub').textContent =
      (data.stores || []).length + ' établissement' + ((data.stores||[]).length === 1 ? '' : 's');

    /* Les quatre rôles, nommés. « L'adresse du client » n'existe pas : il y a
       celle qui ouvre la porte, celle à laquelle on écrit, celle qui reçoit les
       factures, et celles des salariés. */
    [ { f:'login', k:'Connexion', v:acct.login,
        why:'La clé du compte. C’est ce que le client tape pour entrer, et elle est unique dans tout Kiwi.' },
      { f:'contact', k:'Contact', v:acct.contact,
        why:'L’adresse à laquelle Kiwi écrit au commerce. Vide : c’est celle de connexion qui sert.' },
      { f:'billing', k:'Facturation', v:acct.billing,
        why:'La comptabilité, quand elle diffère. Vide : c’est celle de connexion qui sert.' },
    ].forEach(function(r){
      var row = h('div', { class:'mailrow' },
        h('span', { class:'k' }, r.k),
        h('span', { class:'v' + (r.v ? '' : ' none') }, r.v || '·même que la connexion'),
        h('button', { class:'mini', disabled: shared.SENIOR === false,
          onClick:function(){ openEmailEditor(r, row); } }, 'Corriger'));
      row.title = r.why;
      host.appendChild(row);
    });

    if ((data.team || []).length){
      var tl = h('div', { class:'teamlist' });
      tl.appendChild(h('p', { class:'sub', style:'margin:14px 0 4px' }, 'Adresses de l’équipe (lecture seule)'));
      data.team.forEach(function(t){
        tl.appendChild(h('div', { class:'tm' },
          h('b', {'data-admin-raw':''}, t.name || '·'), t.role ? h('span', null, t.role) : null,
          h('span', { class:'em' }, t.email),
          h('span', null, t.merchant)));
      });
      tl.appendChild(h('p', { class:'hint', style:'margin-top:6px' },
        'Elles appartiennent au registre du personnel que le commerçant tient lui-même et ne servent à aucune connexion. Modifiables par lui, dans Équipe.'));
      host.appendChild(tl);
    }

    /* ── Réinitialisation ── */
    var rst = h('div', { style:'margin-top:16px' });
    rst.appendChild(h('p', { class:'sub' }, 'Mot de passe'));
    var state = h('span', { class:'state' }, '…');
    var btn = h('button', { class:'mini', disabled:true }, 'Envoyer un lien de réinitialisation');
    rst.appendChild(h('div', { class:'rst' }, btn, state));
    rst.appendChild(h('p', { class:'hint' },
      'Le lien part à l’adresse de connexion du compte, vaut une heure et ne fonctionne qu’une fois. ' +
      'Kiwi ne conserve aucun mot de passe en clair : ni vous ni personne ne peut le lire, et vous ne pouvez pas en choisir un à la place du client. ' +
      'Le lien lui-même n’apparaît ni ici ni dans l’historique.'));
    host.appendChild(rst);

    async function paintReset(){
      var s;
      try { s = await store.resetState(acct.id); } catch(_){ s = { canSend:true }; }
      var bits = [];
      if (s.lastSent) bits.push('dernier envoi ' + ago(s.lastSent));
      if (s.used) bits.push('réinitialisation effectuée ' + ago(s.used));
      else if (s.live) bits.push('un lien est encore valable');
      if (!s.canSend && s.retryAfter) bits.push('nouvel envoi dans ' + Math.ceil(s.retryAfter/60) + ' min');
      if (data.mail === false) bits.push('envoi d’e-mail non configuré côté serveur');
      state.textContent = bits.length ? bits.map(window.KiwiAdminI18n.text).join(' · ') : window.KiwiAdminI18n.text('aucun envoi enregistré');
      btn.disabled = shared.SENIOR === false || !s.canSend;
    }
    btn.addEventListener('click', async function(){
      btn.disabled = true; btn.textContent = 'Envoi…';
      err.textContent = '';
      try {
        var r = await store.sendReset(acct.id, shared.selected.merchant);
        notify('Lien envoyé à ' + (r && r.to ? r.to : 'l’adresse du compte') + '.');
      } catch(e){
        var code = (e && e.body && e.body.error) || '';
        err.textContent =
          code === 'mail-unconfigured' ? 'Aucune sortie e-mail configurée (MAIL_WEBHOOK). Rien n’a été envoyé, et aucun lien n’a été créé · l’ancien reste valable.' :
          code === 'send-failed' ? 'L’e-mail n’est pas parti. Vérifiez l’adresse du compte.' :
          code === 'too-soon' ? 'Un lien vient d’être envoyé. Attendez avant d’en renvoyer un : chaque envoi périme le précédent.' :
          code === 'operator-code-required' ? 'Il faut un code opérateur personnel pour ce geste.' :
          code === 'migration-needed' ? 'Base pas encore migrée : relancez schema.sql.' : 'Échec de l’envoi.';
      }
      btn.textContent = 'Envoyer un lien de réinitialisation';
      await paintReset();
      renderAudit();
    });
    paintReset();
  }

  /* Corriger une adresse. Tout ce qui compte est à l'écran AVANT le bouton :
     quel compte, quel client, ce qui se passe pour lui, et le motif — obligatoire,
     parce que c'est la seule chose que l'historique ne peut pas reconstituer. */
  function openEmailEditor(r, row){
    var host = document.getElementById('acct-body');
    var old = document.getElementById('mail-editor');
    if (old) old.parentNode.removeChild(old);

    var input = h('input', { type:'email', value:r.v || '', placeholder:'nouvelle adresse',
                             'aria-label':'Nouvelle adresse', autocomplete:'off', spellcheck:'false' });
    var why = h('input', { placeholder:'Motif (saisie erronée, adresse perdue…)', 'aria-label':'Motif' });
    var msg = h('p', { class:'err', role:'alert' });
    var go = h('button', { class:'mini danger' }, 'Confirmer le changement');

    var box = h('div', { class:'imp', id:'mail-editor' },
      h('h4', null, 'Corriger l’adresse · ' + window.KiwiAdminI18n.text(r.k)),
      h('p', { class:'lst' },
        h('b', {'data-admin-raw':''}, acct.business || shared.selected.merchant), ' · ', acct.name || '·',
        ' · compte ', h('b', null, acct.login)));

    if (r.f === 'login'){
      box.appendChild(h('div', { class:'box warn' },
        h('p', null, h('b', null, 'La nouvelle adresse devient la connexion immédiatement. '),
          'Kiwi n’a pas d’étape de vérification d’adresse : le client se connectera avec la nouvelle dès l’enregistrement, avec son mot de passe habituel. C’est volontaire · une vérification bloquante enfermerait dehors précisément le client qui a perdu l’accès à son ancienne boîte.'),
        h('p', null, 'Un avis part à l’ancienne adresse, une confirmation à la nouvelle. Aucun mot de passe n’est transmis.'),
        h('p', null, h('b', null, 'Ne casse rien : '),
          'la session, la propriété des établissements et les ventes sont rattachées à l’identifiant du compte, jamais à l’adresse. Pas de second compte, pas de réonboarding, pas de perte de droits · le client reste même connecté.')));
    }
    box.appendChild(h('div', { class:'reason' }, input, why));
    box.appendChild(h('div', { class:'acts' }, go,
      h('button', { class:'mini ghost', onClick:function(){ box.parentNode.removeChild(box); row.querySelector('button').focus(); } }, 'Annuler'), msg));

    /* Une reprise n'est possible que s'il y a quelque chose à reprendre : le
       bouton n'apparaît donc qu'après un premier changement, et il relit le
       journal côté serveur plutôt que de faire retaper l'ancienne adresse de
       mémoire — c'est exactement la saisie qu'on est en train de réparer. */
    go.addEventListener('click', async function(){ await commitEmail(r, input.value.trim(), why.value.trim(), false, go, msg, box); });
    box.appendChild(h('p', { class:'hint' },
      'Le client conteste un changement précédent ? ',
      h('a', { href:'#', onClick:function(e){ e.preventDefault(); commitEmail(r, '', why.value.trim(), true, go, msg, box); } },
        'Rétablir l’adresse précédente'), ' · le motif reste obligatoire.'));

    row.parentNode.insertBefore(box, row.nextSibling);
    setTimeout(function(){ try { input.focus(); } catch(_){} }, 50);
  }

  async function commitEmail(r, email, reason, revert, go, msg, box){
    msg.textContent = '';
    if (!reason){ msg.textContent = 'Indiquez le motif du changement.'; return; }
    if (!revert && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ msg.textContent = 'Adresse invalide.'; return; }
    go.disabled = true; go.textContent = 'Enregistrement…';
    try {
      var res = await store.setEmail({ accountId:acct.id, merchant:shared.selected.merchant,
                                       field:r.f, email:email, reason:reason, revert:revert });
      var d = (res && res.delivery) || {};
      var bad = [];
      if (d.old && d.old.indexOf('failed') === 0) bad.push(window.KiwiAdminI18n.text('l’ancienne adresse'));
      if (d.new && d.new.indexOf('failed') === 0) bad.push(window.KiwiAdminI18n.text('la nouvelle'));
      notify(bad.length
        ? 'Adresse changée. Avis non délivré à ' + bad.join(' ' + window.KiwiAdminI18n.text('et') + ' ') + '.'
        : 'Adresse changée, les deux adresses ont été prévenues.');
      if (box.parentNode) box.parentNode.removeChild(box);
      /* Le nom affiché en tête de console vient de la fiche client : on la
         recharge, sinon l'ancienne adresse resterait à l'écran. */
      if (r.f === 'login' && shared.selected) shared.selected.email = res.next;
      await renderAccount();
      await renderClients();
      renderAudit();
    } catch(e){
      go.disabled = false; go.textContent = 'Confirmer le changement';
      var code = (e && e.body && e.body.error) || '';
      msg.textContent =
        code === 'email-taken' ? 'Cette adresse appartient déjà à un autre compte' +
          ((e.body && e.body.business) ? ' (' + e.body.business + ')' : '') + '. Rien n’a été changé.' :
        code === 'operator-code-required' ? 'Il faut un code opérateur personnel pour ce geste.' :
        code === 'unchanged' ? 'C’est déjà l’adresse enregistrée.' :
        code === 'no-history' ? 'Aucun changement précédent à rétablir.' :
        code === 'bad-email' ? 'Adresse invalide.' :
        code === 'migration-needed' ? 'Base pas encore migrée : relancez schema.sql.' : 'Échec, rien n’a été changé.';
    }
  }

  async function renderOperators(){
    var wrap = document.getElementById('op-list'); clear(wrap);
    var ops = await store.operators();
    document.getElementById('op-count').textContent = ops.length + ' code' + (ops.length>1?'s':'');
    var add = document.getElementById('op-add');
    // The team passcode may bootstrap exactly one named operator. Once a named
    // operator exists, only another live named operator can change this list.
    add.disabled = shared.SENIOR === false && ops.length > 0;
    if (!ops.length) { wrap.appendChild(h('p', { class:'empty' }, 'Aucun opérateur. Ajoutez le premier code ci-dessous.')); return; }
    ops.forEach(function(o){
      wrap.appendChild(h('div', { class:'op-item' },
        h('b', null, '••••'),
        o.label ? h('span', { class:'nm', 'data-admin-raw':'' }, o.label) : null,
        h('span', { class:'spacer' }),
        h('button', { class:'mini danger', disabled:shared.SENIOR === false,
          onClick:async function(e){ var button=e.currentTarget; button.disabled=true; try { await store.delOperator(o.id); renderOperators(); } catch(error){ document.getElementById('op-err').textContent=refused(error); button.disabled=false; } } }, 'Supprimer')
      ));
    });
  }

  // ── wire controls ───────────────────────────────────────────────────────────
  document.getElementById('pin-add').addEventListener('click', async function(){
    if (!shared.selected) return;
    if (shared.SENIOR === false) { document.getElementById('pin-err').textContent = 'Code opérateur personnel requis.'; return; }
    var err = document.getElementById('pin-err'); err.textContent = '';
    var pin = document.getElementById('pin-new').value.trim();
    var name = document.getElementById('pin-name').value.trim();
    var role = document.getElementById('pin-role').value;
    if (!/^\d{4}$/.test(pin)) { err.textContent = 'PIN à 4 chiffres.'; return; }
    var submit = document.getElementById('pin-add');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await store.addPin(shared.selected.merchant, pin, name, role, window.KiwiAdminOwnerCodes ? await window.KiwiAdminOwnerCodes.askReplace(store, shared.selected.merchant, role) : false);
      document.getElementById('pin-new').value = ''; document.getElementById('pin-name').value = '';
      renderPins();
    } catch(e){ err.textContent = (e.body && e.body.error === 'pin-exists') ? window.KiwiAdminI18n.text('Ce PIN existe déjà.') : refused(e); } finally { submit.disabled = false; }
  });

  document.getElementById('op-add').addEventListener('click', async function(){
    var err = document.getElementById('op-err'); err.textContent = '';
    if (shared.SENIOR === false && !document.getElementById('op-add').disabled) {
      // Only the empty-table bootstrap reaches this branch. The server remains
      // authoritative and will refuse it if another operator appeared meanwhile.
    } else if (shared.SENIOR === false) {
      err.textContent = 'Code opérateur personnel requis.'; return;
    }
    var label = document.getElementById('op-label').value.trim();
    var code = document.getElementById('op-code').value.trim();
    if (code.length < 10) { err.textContent = 'Code trop court (10 caractères min.). Ce code ouvre les données de TOUS les commerçants.'; return; }
    var submit = document.getElementById('op-add');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await store.addOperator(label, code);
      document.getElementById('op-label').value = ''; document.getElementById('op-code').value = '';
      renderOperators();
    } catch(e){ err.textContent = refused(e); } finally { submit.disabled = false; }
  });

  document.getElementById('ts-search').addEventListener('click', function(){ renderTestSales(); });
  ['ts-from','ts-to','ts-method','ts-state'].forEach(function(id){
    document.getElementById(id).addEventListener('change', function(){ renderTestSales(); });
  });

  document.getElementById('biz-save').addEventListener('click', function(){ saveBiz(); });


  /* La recherche du roster. Filtrée à la frappe et localement : le roster est
     déjà en mémoire, donc une requête par caractère ne rapporterait rien.
     Échap vide le champ — et c'est pour ça que le raccourci global « Échap
     referme le panneau » laisse déjà la main aux champs de saisie. */
  (function(){
    var q = document.getElementById('cli-q');
    var clr = document.getElementById('cli-clr');
    function apply(){
      shared.CLI_Q = q.value.trim();
      clr.hidden = !shared.CLI_Q;
      renderClients();
    }
    q.addEventListener('input', apply);
    q.addEventListener('keydown', function(e){
      if (e.key === 'Escape' && q.value){ e.stopPropagation(); q.value = ''; apply(); }
    });
    clr.addEventListener('click', function(){ q.value = ''; apply(); q.focus(); });
  })();

  /* Filtres CRM — locaux, instantanés et sans nouvelle requête. La recherche,
     l'état et le tri peuvent donc se combiner sans faire clignoter le roster. */
  (function(){
    var filters = document.getElementById('crm-filter');
    var sort = document.getElementById('crm-sort');
    if (filters){
      filters.addEventListener('click', function(e){
        var b = e.target && e.target.closest && e.target.closest('button[data-filter]');
        if (!b) return;
        shared.CRM_FILTER = b.getAttribute('data-filter') || 'all';
        [].slice.call(filters.querySelectorAll('button')).forEach(function(x){ x.classList.toggle('on', x === b); });
        renderClients();
      });
    }
    period.mount(async function(){
      renderClients();   // « … » tout de suite, jamais les chiffres de l'ancienne période
      if (!shared.LIVE) { period.demo(shared.CRM_CLIENTS); return renderClients(); }
      var rows = period.take(await api('/clients' + period.query()));
      if (rows) { shared.CRM_CLIENTS = rows; shared.ROSTER_LOADED = true; await renderClients(); }
    });
    if (sort){ sort.addEventListener('change', function(){ shared.CRM_SORT = sort.value || 'recent'; renderClients(); }); }
  })();

  document.getElementById('manage-close').addEventListener('click', function(){ deselect(); });

  /* Cliquer à côté referme aussi — mais « à côté » veut dire le fond de page, et
     rien d'autre. Le panneau tient des champs, des listes déroulantes et des
     cases à cocher : un clic dedans qui le ferait disparaître sous les doigts
     ferait perdre une saisie en cours. On exige donc que la cible n'appartienne
     à AUCUNE section — ni la gestion, ni la liste des clients (ses lignes ont
     déjà leur propre bascule), ni les opérateurs, ni l'en-tête.
     Sur mousedown et pas sur click : sélectionner du texte dans le panneau et
     relâcher le bouton au-dehors compte comme un clic sur le fond, et refermait
     le panneau qu'on était en train de lire. */
  document.addEventListener('mousedown', function(e){
    if (!shared.selected) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('section, header, aside, nav, dialog, [role="dialog"], .ks-shell')) return;
    deselect();
  });

  // Échap referme, sauf quand le curseur est dans un champ : là, Échap appartient
  // au champ (vider une recherche, refermer une liste déroulante native).
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape' || !shared.selected) return;
    var a = document.activeElement;
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    deselect();
  });

  document.getElementById('refresh').addEventListener('click', function(){ boot(true); });
  document.getElementById('health-refresh').addEventListener('click', function(){ if (shared.selected) renderHealth(); });
  document.getElementById('quit').addEventListener('click', function(){ window.KiwiAdminApi.leave(); location.href = '/'; });

  /* Revenue is operational data, so the portfolio cannot stay frozen at the
     value from page load. Fetch the roster and overview as one snapshot and
     publish it only when both requests succeed; a transient network failure
     leaves the last coherent numbers visible. */
  async function refreshPortfolioMetrics(){
    if (!shared.LIVE || shared.REFRESH_BUSY || shared.METRICS_BUSY) return;
    shared.METRICS_BUSY = true;
    try {
      var fresh = await Promise.all([api('/clients' + period.query()), store.overview()]);
      var roster = fresh[0] || {}, overview = fresh[1], rows = period.take(roster);
      if (!rows) return;   // la période a changé entre-temps : sa propre lecture arrive
      shared.CRM_CLIENTS = rows;
      shared.ROSTER_LOADED = true;
      shared.ROSTER_AT = roster.now || Date.now();
      if (typeof roster.senior === 'boolean') shared.SENIOR = roster.senior;
      shared.MAIL_OK = !!roster.mail;
      await Promise.all([renderOverview(overview), renderClients()]);
    } catch (_) {
      /* Keep the last complete snapshot. The manual refresh still exposes
         backend-down mode if the outage persists. */
    } finally { shared.METRICS_BUSY = false; }
  }
  function portfolioRefreshAllowed(){
    var active = document.activeElement;
    return !document.hidden && !document.querySelector('dialog[open]')
      && !(active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }
  setInterval(function(){ if (portfolioRefreshAllowed()) refreshPortfolioMetrics(); }, 30000);
  document.addEventListener('visibilitychange', function(){
    if (portfolioRefreshAllowed()) refreshPortfolioMetrics();
  });

  // ── boot: probe live vs mock, then render ────────────────────────────────────
  async function boot(isRefresh){
    if(shared.REFRESH_BUSY)return;
    shared.REFRESH_BUSY=true;
    try {
    if (shared.LIVE === null || isRefresh){
      try {
        var probe = await api('/clients' + period.query());
        shared.CRM_CLIENTS = period.take(probe) || probe.clients; shared.ROSTER_LOADED=true; shared.ROSTER_AT=probe.now || Date.now();
        shared.SENIOR=probe.senior; shared.MAIL_OK=!!probe.mail;
        if (shared.BACKEND_DOWN) { location.reload(); return; }
        shared.LIVE = true; shared.BACKEND_DOWN = false;
      } catch(e){
        if (!MOCK_ALLOWED) {
          shared.LIVE = false; shared.BACKEND_DOWN = true;
          renderMode(); renderUnavailable(); return;
        }
        shared.LIVE = false; shared.BACKEND_DOWN = false;
      }
    }
    renderMode();
    /* La vue d'ensemble et le roster partent ensemble : ce sont deux requêtes
       indépendantes, et attendre l'une pour lancer l'autre doublerait le temps
       avant le premier écran utile. renderOverview() porte sa propre gestion
       d'échec (une route pas encore déployée n'empêche pas la console de
       servir), donc elle ne peut pas faire tomber le démarrage. */
    await Promise.all([renderOverview(), renderClients()]);
    await renderOperators();
    if (shared.selected){ await Promise.all([renderPins(), renderAttendanceLink(), renderFeatures(), renderBiz(), renderHealth(), renderAudit(), renderTestSales(), renderAccount()]); }
    } finally { shared.REFRESH_BUSY=false; }
  }
  window.KiwiOperator = {
    snapshot:function(){return {clients:shared.CRM_CLIENTS,now:shared.ROSTER_AT,overview:shared.OVERVIEW_DATA,live:shared.LIVE};},
    open:function(merchant){var c=shared.CRM_CLIENTS.find(function(x){return x.merchant===merchant;});if(c)return select(c);},
    close:deselect,refresh:function(){return boot(true);},refreshMetrics:refreshPortfolioMetrics,api:api,
    dashboard:openDashboard
  };
  boot(false);
})();
/* Santé de Kiwi s'ouvre dans sa propre fenêtre, réutilisée si elle l'est déjà.
   Sans JavaScript ou si le navigateur refuse la fenêtre, le lien garde son
   target nommé et ouvre un onglet. */
document.querySelectorAll('a[data-op-window]').forEach(function(a){
  a.addEventListener('click', function(ev){
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
    var w = window.open(a.href, a.target, 'popup,width=1280,height=900');
    if (w) { ev.preventDefault(); try { w.focus(); } catch(_){} }
  });
});
