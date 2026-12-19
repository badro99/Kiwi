/* assets/admin/console.js · la console opérateur (kiwi-admin.html), première moitié : le magasin
   /api/admin, la liste des clients, la recherche et la vue d'ensemble. Tiré tel quel du script en
   ligne de la page. Les outils, le registre des métiers et la démo locale viennent de
   assets/admin/console-kit.js, chargé juste avant ; la fiche, les ventes de test, le compte, le
   câblage et le démarrage sont dans assets/admin/console-dossier.js, chargé juste après.

   Les deux moitiés étaient une seule fermeture. Ce qu'elles se partagent passe maintenant par
   window.KiwiAdminConsoleCore :
   · shared : l'état que les deux moitiés lisent ET écrivent (client ouvert, mode réel, filtres,
     liste, drapeaux d'occupation, sélection des ventes de test). Une seule case par valeur,
     jamais une copie : une copie divergerait à la première écriture ;
   · later : les rendus de la fiche que cette moitié appelle (ouvrir un client les lance tous).
     console-dossier.js les y pose avant son démarrage ; rien ici ne les appelle au chargement ;
   · le reste, en lecture seule (fonctions et constantes), repris par console-dossier.js. */
(function(){
  'use strict';
  var kit = window.KiwiAdminConsoleKit;
  var h = kit.h, clear = kit.clear, notify = kit.notify, modal = kit.modal, refused = kit.refused,
    fmt = kit.fmt, ago = kit.ago, TYPES = kit.TYPES, typeLabel = kit.typeLabel,
    rolesForType = kit.rolesForType, roleLabel = kit.roleLabel, CORE_MODULES = kit.CORE_MODULES,
    VERTICAL_MODULES = kit.VERTICAL_MODULES, OPTIN_MODULES = kit.OPTIN_MODULES,
    CAISSE_MODES = kit.CAISSE_MODES, CAISSE_ACTIONS = kit.CAISSE_ACTIONS,
    ADDON_MODULES = kit.ADDON_MODULES, modulesForType = kit.modulesForType,
    MOCK_ALLOWED = kit.MOCK_ALLOWED, mock = kit.mock, saveMock = kit.saveMock,
    TIER_PRICE = kit.TIER_PRICE, ANNUAL_PRICE = kit.ANNUAL_PRICE, agreedMonthly = kit.agreedMonthly,
    agreedUnit = kit.agreedUnit, mockOverview = kit.mockOverview, MOCK_REASONS = kit.MOCK_REASONS,
    mockSales = kit.mockSales, mockImpact = kit.mockImpact, isDemoClient = kit.isDemoClient, period = kit.period;
  var shared = {}, later = {};
  // ── store: real /api/admin/* in production; mock only on an explicit local dev
  // environment. A production API failure must never replace real clients with
  // plausible seeded records: support must see the outage and be unable to act.
  shared.LIVE = null; // null=unknown, true/false once probed
  shared.BACKEND_DOWN = false;

  /* Toute route privilégiée passe par le propriétaire unique (assets/admin-api.js). */
  async function api(path, opts){
    /* Un geste qui écrit invalide la liste même quand sa réponse se perd : le serveur
       a peut-être appliqué, et la relecture doit alors aller au serveur, pas au cache. */
    try { return await window.KiwiAdminApi.request(path, opts); }
    finally { if (opts && opts.method && opts.method !== 'GET') shared.ROSTER_LOADED = false; }
  }

  shared.ROSTER_LOADED = false, shared.ROSTER_AT = 0, shared.OVERVIEW_DATA = null, shared.REFRESH_BUSY = false, shared.METRICS_BUSY = false;
  var store = {
    async clients(){
      if (shared.LIVE) {
        var r = await api('/clients' + period.query());
        /* La console apprend son propre niveau de droits en même temps que le
           roster : lire, tout opérateur ; agir sur les livres et les accès, un
           code opérateur nommé. Voir isSeniorOperator() côté serveur. */
        if (typeof r.senior === 'boolean') shared.SENIOR = r.senior;
        shared.MAIL_OK = !!r.mail;
        shared.ROSTER_AT = r.now || Date.now();
        return period.take(r) || r.clients;
      }
      /* En démo il n'y a pas de code opérateur du tout : on ne fait pas semblant
         d'être bridé, sinon les parcours ne s'exercent jamais avant la prod. */
      shared.SENIOR = true; shared.MAIL_OK = false;
      return period.demo(mock().clients);
    },
    async pins(merchant){
      if (shared.LIVE) { return (await api('/pins?merchant=' + encodeURIComponent(merchant))).pins; }
      return (mock().pins[merchant] || []);
    },
    async attendanceLink(merchant){
      if (shared.LIVE) return api('/attendance-link?merchant=' + encodeURIComponent(merchant));
      return { ok:true, merchant:merchant, link:location.origin + '/kiwi-serveur?pointage=demo-' + encodeURIComponent(merchant) };
    },
    async addPin(merchant, pin, name, role, replaceOwner){
      if (shared.LIVE) { return (await api('/pins', { method:'POST', body:JSON.stringify({ merchant:merchant, pin:pin, name:name, role:role, replaceOwner:replaceOwner === true }) })).pin; }
      var m = mock(); (m.pins[merchant] = m.pins[merchant] || []);
      if (m.pins[merchant].some(function(p){ return p.pin === pin; })) { var e=new Error('dupe'); e.body={error:'pin-exists'}; throw e; }
      var rec = { id:'mk'+Date.now(), pin:pin, name:name, role:role }; m.pins[merchant].push(rec); saveMock(m); return rec;
    },
    async delPin(merchant, id){
      if (shared.LIVE) { return api('/pins?id=' + encodeURIComponent(id), { method:'DELETE' }); }
      var m = mock(); m.pins[merchant] = (m.pins[merchant]||[]).filter(function(p){ return p.id !== id; }); saveMock(m);
    },
    async config(merchant){
      if (shared.LIVE) { return (await api('/config?merchant=' + encodeURIComponent(merchant))).features; }
      return (mock().features[merchant] || {});
    },
    async setConfig(merchant, features, plan){
      if (shared.LIVE) { return api('/config', { method:'PUT', body:JSON.stringify({ merchant:merchant, features:features, plan:plan }) }); }
      // En mode démo le journal est tenu ici, pour que le panneau se comporte
      // exactement comme en production (l'écriture réelle est faite par
      // functions/api/admin/config.js, qui compare l'avant et l'après).
      var m = mock(); var prev = m.features[merchant] || {};
      m.audit = m.audit || {};
      Object.keys(features).forEach(function(k){
        if (prev[k] === features[k]) return;
        (m.audit[merchant] = m.audit[merchant] || []).unshift(
          { feature:k, enabled:features[k] ? 1 : 0, actor:'démo', ts:Date.now() });
      });
      m.features[merchant] = features; saveMock(m);
    },
    /* La vue d'ensemble — nos chiffres, pas ceux d'un client. Un seul appel :
       le calcul est fait côté serveur, sur toute la base, parce que le faire
       ici obligerait à télécharger chaque vente de chaque commerçant pour en
       tirer quatre nombres. */
    async overview(){
      if (shared.LIVE) return api('/overview');
      return mockOverview();
    },
    /* La fiche commerciale d'un établissement : sa ville, et le montant convenu
       s'il y en a un. Elle voyage avec la configuration (même table, même
       route) — deux renseignements d'opérateur ne justifiaient pas une
       troisième table ni un troisième appel. */
    async biz(merchant){
      if (shared.LIVE) {
        var r = await api('/config?merchant=' + encodeURIComponent(merchant));
        return { city:r.city || '', mrr:(r.mrr == null ? null : +r.mrr),
          subscriptionKind:r.subscriptionKind || 'paid', billingCycle:r.billingCycle || 'monthly',
          subscriptionStart:r.subscriptionStart || '', subscriptionEnd:r.subscriptionEnd || '',
          trialStart:r.trialStart || '', trialEnd:r.trialEnd || '', trialDays:r.trialDays || 15,
          columns:r.columns || { city:true, mrr:true, lifecycle:true } };
      }
      var hit = (mock().clients || []).filter(function(c){ return c.merchant === merchant; })[0] || {};
      return { city:hit.city || '', mrr:(hit.mrr == null ? null : +hit.mrr),
        subscriptionKind:hit.subscription_kind || 'paid', billingCycle:hit.billing_cycle || 'monthly',
        subscriptionStart:hit.subscription_start || '', subscriptionEnd:hit.subscription_end || '',
        trialStart:hit.trial_start || '', trialEnd:hit.trial_end || '', trialDays:hit.trial_days || 15,
        columns:{ city:true, mrr:true, lifecycle:true } };
    },
    /* On renvoie les modules et le palier courants avec : le PUT écrase la
       ligne entière, donc n'envoyer que la ville effacerait les interrupteurs.
       Même précaution que setType(), pour la même raison. */
    async setBiz(merchant, city, mrr, plan, lifecycle){
      if (shared.LIVE) {
        var features = await store.config(merchant);
        var p = (plan !== undefined) ? plan : ((shared.selected && shared.selected.merchant === merchant && shared.selected.plan) || '');
        return api('/config', { method:'PUT', body:JSON.stringify(Object.assign({
          merchant:merchant, features:features, plan:p, city:city, mrr:mrr }, lifecycle || {})) });
      }
      var m = mock();
      (m.clients || []).forEach(function(c){
        if (c.merchant === merchant){
          c.city = city; c.mrr = mrr; if (plan !== undefined) c.plan = plan;
          if (lifecycle) {
            c.subscription_kind=lifecycle.subscriptionKind; c.billing_cycle=lifecycle.billingCycle;
            c.subscription_start=lifecycle.subscriptionStart; c.subscription_end=lifecycle.subscriptionEnd;
            c.trial_start=lifecycle.trialStart; c.trial_end=lifecycle.trialEnd; c.trial_days=lifecycle.trialDays;
          }
        }
      });
      saveMock(m);
      return { ok:true, columns:{ city:true, mrr:true, lifecycle:true } };
    },
    /* Le journal des changements de modules. `merchant_config` ne garde que le
       dernier état : « les réservations sont coupées » ne dit ni depuis quand,
       ni par qui — et c'est la seule question qui compte quand un client
       rappelle trois mois plus tard. */
    async audit(merchant){
      if (shared.LIVE) {
        try { return (await api('/audit?merchant=' + encodeURIComponent(merchant))).entries || []; }
        catch(_) { return []; }   // endpoint pas encore déployé → panneau vide, pas d'erreur
      }
      return ((mock().audit || {})[merchant] || []);
    },
    async health(merchant){
      if (shared.LIVE) return api('/health?merchant=' + encodeURIComponent(merchant));
      var now = Date.now();
      return { merchant:merchant, checked_ts:now, missing:[], account:{status:'active'},
        configuration:{last_ts:now-60000}, sales:{total:42,last_24h:12,amount_24h:4860,last_ts:now-120000},
        documents:{total:6,last_ts:now-300000}, staff:{total:4}, pairing:{total:1,active:0,last_ts:now-86400000},
        orders:{total:9,pending:1,oldest_pending:now-180000,last_ts:now-30000},
        channels:{total:1,active:1,last_ts:now-360000,last_error:''}, catalog:{rev:8,last_ts:now-400000}, customers:{total:38,last_ts:now-200000} };
    },
    // Set the business type. In LIVE we resend the current features + plan so the
    // PUT (which overwrites them) doesn't clear existing toggles — only the type
    // changes. In mock we stamp the type onto the roster row.
    async setType(merchant, type){
      if (shared.LIVE) {
        var features = await store.config(merchant);
        var plan = (shared.selected && shared.selected.merchant === merchant && shared.selected.plan) || '';
        return api('/config', { method:'PUT', body:JSON.stringify({ merchant:merchant, features:features, plan:plan, type:type }) });
      }
      var m = mock(); (m.clients || []).forEach(function(c){ if (c.merchant === merchant) c.type = type; }); saveMock(m);
      return { ok:true };
    },
    async operators(){
      if (shared.LIVE) { return (await api('/operators')).operators; }
      return mock().operators;
    },
    async addOperator(label, code){
      if (shared.LIVE) { return (await api('/operators', { method:'POST', body:JSON.stringify({ label:label, code:code }) })).operator; }
      var m = mock(); var rec = { id:'mo'+Date.now(), label:label, created_ts:Date.now() }; m.operators.push(rec); saveMock(m); return rec;
    },
    async delOperator(id){
      if (shared.LIVE) { return api('/operators?id=' + encodeURIComponent(id), { method:'DELETE' }); }
      var m = mock(); m.operators = m.operators.filter(function(o){ return o.id !== id; }); saveMock(m);
    },
    /* ── Ventes de test ──────────────────────────────────────────────────── */
    async sales(merchant, f){
      var qs = '/sales?merchant=' + encodeURIComponent(merchant);
      Object.keys(f || {}).forEach(function(k){
        if (f[k] !== '' && f[k] != null) qs += '&' + k + '=' + encodeURIComponent(f[k]);
      });
      if (shared.LIVE) return api(qs);
      return { sales: mockSales(merchant, f), reasons: MOCK_REASONS };
    },
    async saleImpact(merchant, ids){
      if (shared.LIVE) return api('/sales?impact=1&merchant=' + encodeURIComponent(merchant) + '&ids=' + encodeURIComponent(ids.join(',')));
      return mockImpact(merchant, ids);
    },
    async applySales(merchant, ids, action, reason, note, force){
      if (shared.LIVE) return api('/sales', { method:'POST', body:JSON.stringify({
        merchant:merchant, ids:ids, action:action, reason:reason, note:note, force:!!force }) });
      var m = mock(); m.sales = m.sales || {};
      (m.sales[merchant] || []).forEach(function(s){
        if (ids.indexOf(s.id) < 0) return;
        if (action === 'void'){ s.void_ts = Date.now(); s.void_reason = reason; s.void_note = note; s.void_actor = 'démo'; }
        else { s.void_ts = null; s.void_reason = null; s.void_note = null; s.void_actor = null; }
      });
      m.audit = m.audit || {};
      ids.forEach(function(id){
        (m.audit[merchant] = m.audit[merchant] || []).unshift({
          kind:'sale', sale_id:id, action:action, reason:reason || '', note:note || '',
          actor:'démo', amount:0, method:'', ref:'', sale_ts:0, ts:Date.now() });
      });
      saveMock(m);
      return { ok:true, count:ids.length };
    },
    /* ── Compte & adresses ───────────────────────────────────────────────── */
    async account(merchant, email){
      if (shared.LIVE) return api('/account?merchant=' + encodeURIComponent(merchant) +
                           (email ? '&email=' + encodeURIComponent(email) : ''));
      var c = (mock().clients || []).filter(function(x){ return x.merchant === merchant; })[0] || {};
      if (!c.email) return { account:null, reason:'no-account' };
      var m = mock();
      var over = (m.emails || {})[c.email] || {};
      return { account:{ id:'mock-' + c.merchant, login:over.login || c.email, contact:over.contact || '',
                         billing:over.billing || '', name:c.name || '', business:c.business || '',
                         status:c.status || 'active', created_ts:Date.now() - 86400000 * 90 },
               stores:[{ merchant:c.merchant, name:c.business || '' }],
               team:[{ merchant:c.merchant, name:'Sara Idrissi', role:'Vendeuse', email:'sara@' + c.merchant + '.ma' }],
               lastReset:(m.resets || {})[c.email] || null, migrated:true,
               verification:'immediate', mail:false };
    },
    async setEmail(payload){
      if (shared.LIVE) return api('/account', { method:'PUT', body:JSON.stringify(payload) });
      var m = mock(); m.emails = m.emails || {};
      var c = (m.clients || []).filter(function(x){ return x.merchant === payload.merchant; })[0] || {};
      var key = c.email || payload.accountId;
      var cur = m.emails[key] = m.emails[key] || {};
      /* La collision est le cas qu'on teste le plus souvent : la démo doit le
         reproduire, sinon le bouton n'est jamais exercé avant la production. */
      var taken = (m.clients || []).some(function(x){ return x.email === payload.email && x.merchant !== payload.merchant; });
      if (payload.field === 'login' && taken){ var e = new Error('taken'); e.body = { error:'email-taken' }; e.status = 409; throw e; }
      var prev = cur[payload.field] || (payload.field === 'login' ? c.email : '');
      cur[payload.field] = payload.email;
      m.audit = m.audit || {};
      (m.audit[payload.merchant] = m.audit[payload.merchant] || []).unshift({
        kind:'account', action:payload.field === 'login' ? 'email' : payload.field,
        prev:prev, next:payload.email, reason:payload.reason || '', actor:'démo',
        detail:JSON.stringify({ delivery:{ old:'failed:unconfigured', new:'failed:unconfigured' } }), ts:Date.now() });
      saveMock(m);
      return { ok:true, prev:prev, next:payload.email,
               delivery:{ old:'failed:unconfigured', new:'failed:unconfigured' }, verification:'immediate' };
    },
    async resetState(accountId){
      if (shared.LIVE) return api('/reset?accountId=' + encodeURIComponent(accountId));
      return { canSend:true, lastSent:0, retryAfter:0, mail:false };
    },
    async sendReset(accountId, merchant){
      if (shared.LIVE) return api('/reset', { method:'POST', body:JSON.stringify({ accountId:accountId, merchant:merchant }) });
      var e = new Error('mail'); e.status = 503; e.body = { error:'mail-unconfigured' }; throw e;
    },
    async setStatus(email, status){
      if (shared.LIVE) { return api('/clients', { method:'PATCH', body:JSON.stringify({ email:email, status:status }) }); }
      var m = mock();
      (m.clients || []).forEach(function(c){ if (c.email === email) c.status = status; });
      saveMock(m);
      return { ok:true };
    },
    /* Suspendre UN établissement, pas tout le compte. Deux gestes distincts
       parce que ce sont deux décisions distinctes : fermer une boutique qui ne
       paie plus, ou couper l'accès d'un client. Un client qui tient un café et
       une boutique ne doit pas perdre les deux pour l'un. */
    async setStoreStatus(merchant, status){
      if (shared.LIVE) { return api('/clients', { method:'PATCH', body:JSON.stringify({ merchant:merchant, status:status }) }); }
      var m = mock();
      (m.clients || []).forEach(function(c){ if (c.merchant === merchant) c.store_status = status; });
      saveMock(m);
      return { ok:true };
    },
    async deleteClient(merchant, email){
      if (shared.LIVE) {
        // `confirm` répète le slug : le serveur refuse sans lui. Un geste
        // irréversible ne doit pas tenir dans un seul clic.
        var qs = '/clients?merchant=' + encodeURIComponent(merchant) +
                 '&confirm=' + encodeURIComponent(merchant) +
                 (email ? '&email=' + encodeURIComponent(email) : '');
        return api(qs, { method:'DELETE' });
      }
      var m = mock();
      m.clients = (m.clients || []).filter(function(c){ return c.merchant !== merchant; });
      if (m.pins) delete m.pins[merchant];
      if (m.features) delete m.features[merchant];
      saveMock(m);
      return { ok:true };
    },
  };

  // ── render ─────────────────────────────────────────────────────────────────
  shared.selected = null;
  /* null = pas encore su ; true = code opérateur nommé (peut agir) ;
     false = entré par l'accès équipe partagé (peut regarder). */
  shared.SENIOR = null;
  shared.MAIL_OK = false;

  function renderMode(){
    var b = document.getElementById('mode-badge');
    b.textContent = shared.BACKEND_DOWN ? 'Indisponible' : (shared.LIVE ? 'Live · D1' : 'Démo locale');
    b.className = 'badge' + (shared.LIVE ? '' : ' mock');
  }

  function renderUnavailable(){
    shared.selected = null;
    document.getElementById('manage').hidden = true;
    var signedOut = window.KiwiAdminApi.signedOut();
    document.getElementById('cli-count').textContent = signedOut ? 'console verrouillée' : 'service indisponible';
    var body = document.getElementById('cli-body'); clear(body);
    body.appendChild(h('tr', null,
      h('td', { colspan:'7', style:'padding:30px 18px;color:var(--warn);font-weight:600;line-height:1.55' },
        signedOut ? 'La console est verrouillée. Appuyez sur Rafraîchir et entrez votre code opérateur : vos clients s’affichent aussitôt.'
        : 'Impossible de charger les données réelles. Aucune donnée de démonstration n’est affichée et aucune action client n’est autorisée. Vérifiez le service puis utilisez Rafraîchir.')));
    var ops = document.getElementById('op-list'); clear(ops);
    ops.appendChild(h('p', { class:'empty' }, 'Opérateurs indisponibles tant que le service réel ne répond pas.'));
    document.getElementById('op-count').textContent = '';
    /* La vue d'ensemble se vide avec le reste. Laisser quatre grands chiffres à
       l'écran pendant que le service est tombé, c'est présenter le dernier état
       connu comme l'état actuel — exactement l'erreur que le mode « service
       indisponible » existe pour empêcher. */
    clear(document.getElementById('ov-cards'));
    var ov = document.getElementById('ov-body'); clear(ov);
    ov.appendChild(h('p', { class:'ov-empty', style:'color:var(--warn);font-weight:600' },
      'Chiffres indisponibles : le service réel ne répond pas. Rien n’est affiché plutôt qu’un état périmé.'));
    document.getElementById('ov-stamp').textContent = '';
  }

  function openDashboard(merchant){
    try { localStorage.setItem('kiwiLiveMerchant', merchant); } catch(_){}
    // op=1 → operator view (banner + forced live feed); merchant= is authoritative
    // so the dashboard shows THIS client, never the operator's own last context.
    window.open('/dashboard.html?op=1&merchant=' + encodeURIComponent(merchant), '_blank');
  }

  function openPrivateDashboard(merchant){
    window.open('/dashboard.html?op=1&privacy=1&merchant=' + encodeURIComponent(merchant), '_blank');
  }

  /* God-mode till access is a one-shot, store-scoped hand-off. The caisse still
     verifies the live named-operator cookie with /api/me before skipping the
     employee PIN; copying this localStorage record alone grants nothing. */
  function openCaisse(c, opts){
    var venue = {
      merchant: c.merchant || '',
      venueId: c.venue_id || c.venueId || '',
      type: c.type || '', subtype: c.subtype || '',
      name: c.business || c.merchant || '', location: c.city || ''
    };
    try { localStorage.setItem('kiwiPairHandoff', JSON.stringify(Object.assign({ ts:Date.now(), operator:true }, venue))); } catch(_){ }
    /* Keep old direct links compatible, but the caisse now requires an
       explicit opening gesture. Visiting a client is not opening its books. */
    var direct = !!(opts && opts.direct);
    window.open('/kiwi-caisse.html?pair=1&op=1' + (direct ? '&direct=1' : '')
      + '&merchant=' + encodeURIComponent(venue.merchant), '_blank');
  }

  var demosOpen = false;

  /* ── Chercher un client ────────────────────────────────────────────────────
     Le roster n'avait aucune recherche : on descendait la liste à l'œil, ce qui
     tient tant qu'on a douze clients et cesse de tenir bien avant cent.
     Les accents sont retirés des DEUX côtés — taper « fes » doit trouver Fès,
     et taper « Fès » doit trouver une fiche saisie « Fes ». normalize('NFD') +
     suppression des diacritiques est la seule façon de le faire sans tenir une
     table de correspondance. Sur un navigateur sans normalize (aucun
     aujourd'hui), on retombe sur la comparaison brute plutôt que d'échouer. */
  shared.CLI_Q = '';
  shared.CRM_FILTER = 'all';
  shared.CRM_SORT = 'recent';
  shared.CRM_CLIENTS = [];
  function foldText(s){
    s = String(s == null ? '' : s).toLowerCase();
    try { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(_) { return s; }
  }
  function isoToday(){
    var d=new Date(), pad=function(n){return String(n).padStart(2,'0');};
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  }
  function addDaysIso(iso, days){
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00Z');
    if (isNaN(d.getTime())) return '';
    d.setUTCDate(d.getUTCDate() + Number(days || 0));
    return d.toISOString().slice(0,10);
  }
  function addCycleIso(iso, cycle){
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00Z');
    if (isNaN(d.getTime())) return '';
    cycle === 'annual' ? d.setUTCFullYear(d.getUTCFullYear() + 1) : d.setUTCMonth(d.getUTCMonth() + 1);
    return d.toISOString().slice(0,10);
  }
  function daysUntil(iso){
    if (!iso) return null;
    var end = new Date(iso + 'T12:00:00Z').getTime();
    var today = new Date(isoToday() + 'T12:00:00Z').getTime();
    return isNaN(end) ? null : Math.ceil((end - today) / 86400000);
  }
  function renderBillingAlerts(rows){
    var panel=document.getElementById('billing-alerts'), list=document.getElementById('billing-alerts-list'), title=document.getElementById('billing-alerts-title');
    if(!panel||!list)return;
    var alerts=[];
    (rows||[]).filter(function(c){return !isDemoClient(c)&&c.store_status!=='suspended';}).forEach(function(c){
      var trial=c.subscription_kind==='trial';
      var end=trial?c.trial_end:c.subscription_end;
      var left=daysUntil(end);
      if(left==null||left>7)return;
      alerts.push({c:c,left:left,end:end,trial:trial});
    });
    alerts.sort(function(a,b){return a.left-b.left;});
    clear(list); panel.hidden=!alerts.length;
    if(!alerts.length)return;
    title.textContent=alerts.length+' échéance'+(alerts.length>1?'s':'')+' à traiter';
    alerts.forEach(function(a){
      var wording=a.left<0?'expiré depuis '+Math.abs(a.left)+' j':a.left===0?'expire aujourd’hui':'expire dans '+a.left+' j';
      var btn=h('button',{type:'button'},'Ouvrir la fiche'); btn.onclick=function(){select(a.c);};
      list.appendChild(h('div',{class:'billing-alert'+(a.left<0?' expired':'')},
        h('span',null,h('b',null,a.c.business||a.c.merchant),' · '+(a.trial?'Essai':'Abonnement')+' '+wording+' ('+stampDay(a.end)+')'),btn));
    });
  }
  function filterClients(rows){
    var filtered = rows.filter(function(c){
      var pending = window.KiwiAdminPolicy.access(c) === 'pending';
      var suspended = window.KiwiAdminPolicy.access(c) === 'suspended';
      if (shared.CRM_FILTER === 'pending' && !pending) return false;
      if (shared.CRM_FILTER === 'suspended' && !suspended) return false;
      if (shared.CRM_FILTER === 'active' && (pending || suspended)) return false;
      if (!shared.CLI_Q) return true;
      var q = foldText(shared.CLI_Q);
      return foldText([c.business, c.city, c.name, c.email, c.owner, c.owner_name,
                       c.owner_business, c.merchant, c.plan, typeLabel(c.type)].join(' ')).indexOf(q) >= 0;
    });
    filtered.sort(function(a,b){
      if (shared.CRM_SORT === 'name') return String(a.business || a.merchant).localeCompare(String(b.business || b.merchant), 'fr');
      if (shared.CRM_SORT === 'revenue') return (period.amount(b) || 0) - (period.amount(a) || 0);
      return (b.last_ts || 0) - (a.last_ts || 0);
    });
    return filtered;
  }

  function renderCrmHub(rows){
    window.dispatchEvent(new CustomEvent('kiwi:operator-data', {detail:{clients:rows,now:shared.ROSTER_AT,live:shared.LIVE}}));
    if (window.KiwiOperatorWorkspace) return;
    var pipeline = document.getElementById('crm-pipeline');
    var focus = document.getElementById('crm-focus');
    var focusCount = document.getElementById('crm-focus-count');
    var signals = document.getElementById('crm-signals');
    if (!pipeline || !focus || !signals) return;

    var real = (rows || []).filter(function(c){ return !isDemoClient(c); });
    var now = Date.now(), week = 7 * 24 * 60 * 60 * 1000;
    function pending(c){ return window.KiwiAdminPolicy.access(c) === 'pending'; }
    function suspended(c){ return c.store_status === 'suspended' || c.status === 'suspended'; }
    function stale(c){ return !c.last_ts || now - c.last_ts > week; }

    var lanes = [
      { key:'activation', title:'À activer', rows:real.filter(function(c){ return pending(c) && !suspended(c); }) },
      { key:'active', title:'En croissance', rows:real.filter(function(c){ return !pending(c) && !suspended(c) && !stale(c); }) },
      { key:'attention', title:'À reconquérir', rows:real.filter(function(c){ return suspended(c) || (!pending(c) && stale(c)); }) }
    ];
    clear(pipeline);
    lanes.forEach(function(lane){
      var box = h('div', { class:'crm-lane' },
        h('div', { class:'crm-lane-top' }, h('span', { class:'crm-lane-k', text:lane.title }), h('span', { class:'crm-lane-n', text:String(lane.rows.length) })));
      lane.rows.slice(0,3).forEach(function(c){
        var meta = lane.key === 'activation' ? (c.plan ? planName(c.plan) : 'sans offre') : ago(c.last_ts);
        box.appendChild(h('div', { class:'crm-lane-item' + (lane.key === 'attention' ? ' attention' : '') },
          h('span', { class:'signal' }), h('span', { class:'label', text:c.business || c.merchant }), h('span', { class:'meta', text:meta })));
      });
      if (!lane.rows.length) box.appendChild(h('p', { class:'crm-empty', text:'Rien à signaler' }));
      if (lane.rows.length > 3) box.appendChild(h('p', { class:'crm-empty', text:'+' + (lane.rows.length - 3) + ' autres' }));
      pipeline.appendChild(box);
    });

    var tasks = [];
    real.forEach(function(c){
      if (pending(c)) tasks.push({ rank:1, icon:'01', c:c, title:'Valider l’abonnement', copy:(c.business || c.merchant) + ' attend son activation' });
      else if (suspended(c)) tasks.push({ rank:2, icon:'02', c:c, title:'Compte suspendu', copy:'Décider de la suite avec ' + (c.business || c.merchant) });
      else if (!c.city) tasks.push({ rank:3, icon:'03', c:c, title:'Compléter la fiche', copy:'Localisation manquante · ' + (c.business || c.merchant) });
      else if (stale(c)) tasks.push({ rank:4, icon:'04', c:c, title:'Reprendre contact', copy:'Aucune vente récente · ' + (c.business || c.merchant) });
    });
    tasks.sort(function(a,b){ return a.rank - b.rank; });
    clear(focus);
    tasks.slice(0,5).forEach(function(t){
      focus.appendChild(h('div', { class:'crm-focus-item' },
        h('span', { class:'ico', text:t.icon }),
        h('span', null, h('strong', { text:t.title }), h('small', { text:t.copy })),
        h('button', { type:'button', onClick:function(){ select(t.c); } }, 'Ouvrir')));
    });
    if (!tasks.length) focus.appendChild(h('p', { class:'crm-empty', text:'Tout est à jour. Aucun suivi prioritaire.' }));
    focusCount.textContent = tasks.length ? plural(tasks.length, 'priorité', 'priorités') : 'à jour';

    var groups = groupByOwner(real);
    var live = real.filter(function(c){ return c.last_ts && now - c.last_ts < 15 * 60 * 1000; }).length;
    var withEmail = groups.filter(function(g){ var c=g.head; return !!(c.owner || c.email); }).length;
    var dayAmount = real.reduce(function(sum,c){ return sum + (+c.today_amount || 0); }, 0);
    clear(signals);
    [
      ['Relations unifiées', String(groups.length), real.length + ' établissements · ' + withEmail + ' contacts joignables'],
      ['Activité maintenant', String(live), live === 1 ? 'établissement actif sur 15 min' : 'établissements actifs sur 15 min'],
      ['Encaissements du jour', fmt(dayAmount) + ' MAD', 'Signal portefeuille, jamais un revenu Kiwi']
    ].forEach(function(x){ signals.appendChild(h('div', { class:'crm-signal' }, h('span', { class:'k', text:x[0] }), h('span', { class:'v', text:x[1] }), h('span', { class:'s', text:x[2] }))); });
  }

  /* Group the roster by CLIENT, not by store. One login can hold several
     établissements — a boutique and a restaurant — and each is its own store with
     its own trade, its own till and its own money. Shown flat they read as two
     unrelated merchants, which is exactly the confusion this fixes: rows that
     share an owner are drawn under one band naming the person.

     Rows with no owner (demos, and stores that predate the registry) each get
     their own group, so they render exactly as they always did. */
  function groupByOwner(rows){
    var order = [], byKey = {};
    rows.forEach(function(c){
      var key = c.owner || c.email || ('#' + c.merchant);  // no owner ⇒ alone
      if (!byKey[key]){ byKey[key] = { key:key, stores:[] }; order.push(byKey[key]); }
      byKey[key].stores.push(c);
    });
    order.forEach(function(g){
      // The shop they signed up with leads; the rest by most recent sale.
      g.stores.sort(function(a,b){
        return (b.primary?1:0) - (a.primary?1:0) || (b.last_ts||0) - (a.last_ts||0);
      });
      g.head = g.stores[0];
      // Stamped on the row itself so "Gérer" can tell a lone shop from one of
      // several, and can offer the others, without re-deriving the grouping.
      g.stores.forEach(function(c){ c.siblings = g.stores.length; c.shops = g.stores; });
      g.amount = period.sum(g.stores, period.amount);
      g.count  = period.sum(g.stores, period.count);
      g.last   = g.stores.reduce(function(s,c){ return Math.max(s, c.last_ts||0); }, 0);
    });
    return order;
  }

  /* Un client à plusieurs boutiques tient sur une ligne : qui, quelles boutiques, le total du
     compte. Le + (ou la ligne) montre ses boutiques ; l'état survit à la relecture automatique.
     Une recherche les montre d'office : on ne cache pas ce qui vient d'être trouvé. */
  var unfolded = {};
  function isOpen(g){ return !!(shared.CLI_Q || unfolded[g.key]); }
  function plansOf(g){ return g.stores.map(function(c){ return c.plan || ''; }).filter(function(p, i, all){ return p && all.indexOf(p) === i; }); }
  function ownerRow(g, rows){
    var c = g.head;
    var live = g.last && (Date.now() - g.last < 1000*60*15);
    var mail = c.owner || c.email || '';
    var who = c.owner_name || c.name || mail || c.owner_business || '·';
    var has = function(test){ return g.stores.some(test); };
    var fold = h('button', { type:'button', class:'grp-toggle', 'aria-label':'Établissements de ' + who });
    var tr = h('tr', { class:'owner-row' + (c.status === 'suspended' ? ' suspended' : '') },
      h('td', null,
        h('div', { class:'who' }, who,
          c.status === 'suspended' ? h('span', { class:'sus-badge' }, 'suspendu') : null,
          /* Ce qu'une boutique repliée demande se lit sur la ligne du compte. */
          has(function(s){ return s.store_status === 'pending' || s.subscription === 'pending'; }) ? h('span', { class:'sus-badge folded-only' }, 'abonnement à valider') : null,
          has(function(s){ return s.store_status === 'suspended'; }) ? h('span', { class:'sus-badge folded-only' }, 'boutique fermée') : null),
        h('div', { class:'merchant-meta' }, g.stores.length + ' établissements', ' · ', g.stores.map(function(s){ return s.business || s.merchant; }).join(', '))),
      /* Les mêmes sept cases que les lignes : la colonne « Clé » est masquée par son rang, et une
         case fusionnée décalait ce rang jusqu'à masquer le CA du compte. */
      h('td', { class:'contact' }, mail ? h('small', null, mail) : null),
      h('td', null, plansOf(g).length ? h('span', { class:'plan' }, plansOf(g).join(', ')) : h('span', { class:'op-muted' }, 'Sans plan')),
      h('td', { class:'num' }, period.money(g.amount)),
      h('td', { class:'num' }, period.number(g.count)),
      h('td', null, h('span', { class:'online' + (live?' live':'') }, h('span', { class:'d' }), g.last ? ago(g.last) : 'Aucune vente')),
      h('td', null, h.apply(null, ['div', { class:'row-actions' },
        ].concat(
        /* Le geste qui porte sur le COMPTE vit ici, sur la bande du compte. Il
           était sur chaque ligne d'établissement, où il donnait l'impression de
           ne fermer que cette boutique-là alors qu'il coupait le login et donc
           toutes. Nommer ce qu'on ferme est la moitié du correctif. */
        mail ? [h('button', { class:'mini' + (c.status === 'suspended' ? ' warn' : ''),
          disabled: shared.SENIOR === false,
          onClick:function(e){ e.stopPropagation(); toggleSuspend(c); } },
          c.status === 'suspended' ? 'Réactiver le compte' : 'Suspendre le compte')] : [], [fold])))
    );
    function show(){
      var on = isOpen(g);
      tr.classList.toggle('open', on); fold.setAttribute('aria-expanded', String(on));
      rows.forEach(function(row){ row.hidden = !on; });
    }
    tr.addEventListener('click', function(){ if (shared.CLI_Q) return; unfolded[g.key] = !unfolded[g.key]; show(); });
    show();
    return tr;
  }

  function clientRow(c, inGroup){
    var live = c.last_ts && (Date.now() - c.last_ts < 1000*60*15);
    /* Deux suspensions, et il faut les tenir séparées à l'écran comme au
       serveur. `store_status` ferme CET établissement ; `status` gèle le compte,
       donc tous. Une ligne d'établissement montre la sienne — auparavant elle
       affichait celle du compte et proposait un bouton qui, lui, gelait tout :
       le geste ne correspondait pas à l'endroit où on le posait. */
    var storeOff = c.store_status === 'suspended';
    var subscriptionPending = c.store_status === 'pending' || c.subscription === 'pending';
    var accountOff = c.status === 'suspended';
    var suspended = storeOff || accountOff;
    // Actions. Suspend/Réactiver only shows for real accounts — a demo has no
    // login to freeze. Reversible: suspend cuts access now, reactivate restores it.
    var open = !!(shared.selected && shared.selected.merchant === c.merchant);
    var secondary = [
      h('button', { class:'mini', title:'Chiffres masqués, aucune écriture', onClick:function(e){ e.stopPropagation(); openPrivateDashboard(c.merchant); } }, 'Vue confidentielle'),
      h('button', { class:'mini', onClick:function(e){ e.stopPropagation(); openCaisse(c); } }, 'Accéder à la caisse'),
      // Named operator only: the key is imputable, capped at 7 days, and the
      // owner sees it on the same page (functions/api/agent/keys.js).
      h('button', { class:'mini', disabled: shared.SENIOR === false,
        title:'Clé privée et limitée pour un agent (Claude, Codex) · 7 jours au plus',
        onClick:function(e){ e.stopPropagation(); window.open('/agent-access.html?merchant=' + encodeURIComponent(c.merchant), '_blank'); } }, 'Clé agent'),
      // Lecture seule : le dernier mois clos, à imprimer en PDF et envoyer.
      h('button', { class:'mini',
        title:'Le rapport du dernier mois clos, à imprimer ou enregistrer en PDF pour le client',
        onClick:function(e){ e.stopPropagation(); window.open('/kiwi-report.html?merchant=' + encodeURIComponent(c.merchant), 'kiwi-report-' + c.merchant); } }, 'Rapport mensuel')
    ];
    /* Le bouton de la LIGNE ferme la boutique de la ligne. Celui du compte est
       remonté sur la bande du propriétaire, où il désigne ce qu'il fait. */
    secondary.push(h('button', { class:'mini' + (storeOff ? ' warn' : ''),
      disabled: shared.SENIOR === false || accountOff,
      title: accountOff ? 'Le compte entier est suspendu · réactivez-le d’abord.' : '',
      onClick:function(e){ e.stopPropagation(); toggleStoreSuspend(c); } },
      storeOff ? 'Rouvrir' : 'Fermer'));
    if (subscriptionPending) secondary.unshift(h('button', { class:'mini', disabled:shared.SENIOR === false,
      onClick:function(e){ e.stopPropagation(); activateSubscription(c); } }, 'Activer abonnement'));
    /* La suppression d'un établissement existe désormais, et seulement celle-là :
       son périmètre est exactement ce que porte son slug, donc il se borne. Elle
       est irréversible, gardée par le code opérateur nommé, et demande de
       recopier le slug — voir functions/api/admin/clients.js › onRequestDelete. */
    secondary.push(h('button', { class:'mini danger', disabled: shared.SENIOR === false,
      onClick:function(e){ e.stopPropagation(); askDeleteStore(c); } }, 'Supprimer'));

    var actions = [
      h('button', { class:'mini crm-primary', 'aria-label':'Ouvrir', title:'Ouvrir le tableau de bord', onClick:function(e){ e.stopPropagation(); openDashboard(c.merchant); } }),
      h('button', { class:'mini crm-manage', onClick:function(e){ e.stopPropagation(); toggleSelect(c); } },
        open ? 'Refermer' : 'Gérer'),
      h('details', { class:'action-menu', onClick:function(e){ e.stopPropagation(); } },
        h('summary', { title:'Plus d’actions', 'aria-label':'Plus d’actions pour ' + (c.business || c.merchant) }, '···'),
        h.apply(null, ['div', { class:'action-pop' }].concat(secondary)))
    ];

    var cls = (shared.selected && shared.selected.merchant === c.merchant) ? 'sel' : '';
    if (suspended) cls += (cls ? ' ' : '') + 'suspended';
    if (inGroup) cls += (cls ? ' ' : '') + 'store-row';
    var tr = h('tr', { class: cls, 'data-merchant': c.merchant },
      h('td', null, h('div', { class:'merchant-title', title:c.merchant }, c.business || c.merchant,
                      storeOff ? h('span', { class:'sus-badge' }, 'fermé') : null,
                      subscriptionPending ? h('span', { class:'sus-badge' }, 'abonnement à valider') : null,
                      (accountOff && !inGroup) ? h('span', { class:'sus-badge' }, 'compte suspendu') : null),
                    /* Le métier et la ville : après le nom, c'est ce sur quoi on cherche (« qui avons-nous à
                       Tanger »). La clé se lit au survol du nom et dans le dossier. */
                    h('div', { class:'merchant-meta' }, [c.type ? typeLabel(c.type) || c.type[0].toUpperCase() + c.type.slice(1) : '', c.city].filter(Boolean).join(' · '))),
      /* Un client à plusieurs boutiques porte son contact sur sa bande, pas sur chaque ligne. */
      h('td', { class:'contact' }, !inGroup && c.name ? h('bdi', { title:c.email || null }, c.name) : null,
        // Le numéro donné à l'inscription : un clic ouvre WhatsApp (wa.me veut les chiffres avec indicatif, phone_key).
        !inGroup && c.phone && c.phone_key ? h('a', { href:'https://wa.me/' + encodeURIComponent(c.phone_key), target:'_blank', rel:'noopener noreferrer', 'data-admin-raw':'1', onClick:function(e){ e.stopPropagation(); } }, c.phone)
          : !inGroup && c.email ? h('small', null, c.email) : null,
        // Deux boutiques d'un même client peuvent porter le même nom : leur clé les sépare.
        inGroup ? h('code', null, c.merchant) : null),
      h('td', null, c.requested_plan ? h('div', null, 'Offre demandée', ' · ', c.requested_plan, c.requested_period ? ' · ' : '', c.requested_period === 'annual' ? 'Annuel' : c.requested_period === 'monthly' ? 'Mensuel' : '', ' · ', 'À confirmer') : null, c.plan ? h('span', { class:'plan ' + c.plan }, c.plan) : c.requested_plan ? null : h('span', { class:'op-muted' }, 'Sans plan')),
      h('td', { class:'num' }, period.money(period.amount(c))),
      h('td', { class:'num' }, period.number(period.count(c))),
      h('td', null, h('span', { class:'online' + (live?' live':'') }, h('span', { class:'d' }), c.last_ts ? ago(c.last_ts) : 'Aucune vente')),
      h('td', null, h.apply(null, ['div', { class:'row-actions' }].concat(actions)))
    );
    tr.addEventListener('click', function(){ toggleSelect(c); });
    return tr;
  }

  // Freeze / thaw a paying client. Suspending flips accounts.status; the site
  // gate then revokes their live session on the next request (no data deleted).
  /* Fermer / rouvrir UN établissement. Rien n'est effacé : la caisse cesse
     d'encaisser, les écrans cessent d'écrire, la page de commande publique
     s'éteint — et tout revient intact à la réouverture. */
  async function toggleStoreSuspend(c){
    var next = c.store_status === 'suspended' ? 'active' : 'suspended';
    try {
      await store.setStoreStatus(c.merchant, next);
      c.store_status = next;
      await renderClients();
      notify(next === 'suspended'
        ? 'Établissement fermé : plus d’encaissement ni de commande en ligne. Rien n’est effacé.'
        : 'Établissement rouvert, tout est revenu.');
    } catch(e){
      var err = (e && e.body && e.body.error) || (e && e.message) || 'erreur';
      notify(err === 'store-status-unavailable'
        ? 'La fermeture d’un établissement demande une mise à niveau technique. Aucune donnée n’a été modifiée.'
        : 'Échec : ' + err);
    }
  }

  async function activateSubscription(c){
    try {
      await store.setStoreStatus(c.merchant, 'active');
      c.store_status = 'active'; c.subscription = 'active';
      if (shared.selected && shared.selected.merchant === c.merchant) shared.selected = c;
      renderSubscription(); await renderClients();
      notify('Abonnement activé pour cet établissement. Les actions sont maintenant ouvertes.');
    } catch(e){ notify('Échec : ' + ((e && e.body && e.body.error) || (e && e.message) || 'erreur')); }
  }

  async function pauseSubscription(c){
    try {
      await store.setStoreStatus(c.merchant, 'pending');
      c.store_status = 'pending'; c.subscription = 'pending';
      if (shared.selected && shared.selected.merchant === c.merchant) shared.selected = c;
      renderSubscription(); await renderClients();
      notify('Abonnement remis en attente. Le client peut explorer sans agir.');
    } catch(e){ notify('Échec : ' + ((e && e.body && e.body.error) || (e && e.message) || 'erreur')); }
  }

  function renderSubscription(){
    var title=document.getElementById('subscription-title'), copy=document.getElementById('subscription-copy'), btn=document.getElementById('subscription-action');
    if(!title||!copy||!btn||!shared.selected)return;
    var pending=shared.selected.store_status==='pending'||shared.selected.subscription==='pending';
    title.className=pending?'pending':'active';
    title.textContent=pending?'Abonnement en attente':'Abonnement actif';
    copy.textContent=pending
      ? 'Onboarding terminé. Le client peut explorer ; ajouts, exports et écritures restent verrouillés.'
      : 'Cet établissement peut utiliser ses fonctionnalités et enregistrer des opérations.';
    btn.disabled=shared.SENIOR===false;
    btn.textContent=pending?'Activer cet établissement':'Remettre en attente';
    btn.onclick=function(){ pending?activateSubscription(shared.selected):pauseSubscription(shared.selected); };
  }

  /* Supprimer un établissement. Irréversible, donc on montre d'abord ce qui va
     disparaître et on fait recopier le slug — un clic seul ne suffit pas. */
  function askDeleteStore(c){
    var m = modal('Supprimer « ' + (c.business || c.merchant) + ' »',
      'Cet établissement et TOUT ce qu’il contient · ventes, clôtures, catalogue, '
      + 'carte, clients, codes équipe, appairages · seront effacés définitivement. '
      + 'Les journaux d’opérateur sont conservés. Recopiez son identifiant pour confirmer.');
    var input = h('input', { class:'inp', placeholder:c.merchant, 'aria-label':'Identifiant à recopier : ' + c.merchant, autocomplete:'off', style:'width:100%;margin:10px 0' });
    var msg = h('p', {class:'err',role:'alert'});
    var go = h('button', { class:'mini danger', disabled:true }, 'Supprimer définitivement');
    input.addEventListener('input', function(){ go.disabled = input.value.trim() !== c.merchant; });
    go.addEventListener('click', async function(){
      go.disabled = true; go.textContent = 'Suppression…';
      try {
        var r = await store.deleteClient(c.merchant, '');
        m.close();
        await renderClients();
        var n = Object.keys((r && r.removed) || {}).length;
        notify(window.KiwiAdminI18n.text('Établissement supprimé.') + ' « ' + c.merchant + ' » · ' + window.KiwiAdminI18n.text('Tables purgées : ' + n));
      } catch(e){
        if (e && e.uncertainCommit) {
          /* Réponse perdue : le serveur a peut-être déjà supprimé. Ni faux refus ni nouveau départ à l'aveugle : on relit la liste. */
          go.textContent = window.KiwiAdminI18n.text('Résultat incertain');
          msg.textContent = window.KiwiAdminI18n.text('La réponse du serveur n’est pas arrivée : la suppression a peut-être eu lieu. Vérifiez la liste des clients avant de réessayer.');
          try { await renderClients(); } catch(_){}
          return;
        }
        go.disabled = false; go.textContent = 'Supprimer définitivement';
        msg.textContent = refused(e);
      }
    });
    m.body.appendChild(input);
    m.body.appendChild(msg);
    m.body.appendChild(h('div', { class:'row-actions' }, go));
  }

  async function toggleSuspend(c){
    var next = c.status === 'suspended' ? 'active' : 'suspended';
    try {
      await store.setStatus(c.email, next);
      c.status = next;
      await renderClients();
      notify(next === 'suspended'
        ? 'Compte suspendu, accès coupé à la prochaine requête.'
        : 'Compte réactivé, accès rétabli.');
    } catch(e){
      if (e && e.uncertainCommit) {
        /* Réponse perdue : le serveur a peut-être déjà appliqué le changement. Pas de faux « échec »,
           pas d'ancien statut gardé en mémoire : on relit la liste avant de proposer un autre geste. */
        try { await renderClients(); } catch(_){}
        notify('La réponse du serveur n’est pas arrivée : le changement de statut a peut-être eu lieu. Vérifiez la liste des clients avant de réessayer.');
        return;
      }
      notify('Échec : ' + ((e && e.body && e.body.error) || (e && e.message) || 'erreur'));
    }
  }

  /* ══ VUE D'ENSEMBLE ════════════════════════════════════════════════════════
     Quatre cartes, une courbe, deux classements. Chaque nombre porte sa base de
     calcul dessous : « 1,24 M » ne veut rien dire tant qu'on ne sait pas sur
     combien de jours et sur combien d'établissements, et c'est sur cet écran
     qu'on décidera d'embaucher ou d'ouvrir une ville. Ce qui n'est pas connu
     est écrit comme inconnu — jamais rangé dans « autre », jamais compté zéro. */
  function big(n){
    n = Math.round(+n || 0);
    if (n >= 1000000) return (n / 1000000).toFixed(2).replace('.', ',') + ' M';
    return fmt(n);
  }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function ovCard(k, value, unit, subNodes){
    var v = h('div', { class:'ov-v' }, String(value));
    if (unit) v.appendChild(h('span', { class:'u', text:unit }));
    var card = h('div', { class:'ov-card' }, h('div', { class:'ov-k', text:k }), v);
    var sub = h('p', { class:'ov-sub' });
    (subNodes || []).forEach(function(n){ if (n) sub.appendChild(typeof n === 'string' ? document.createTextNode(n) : n); });
    if (sub.childNodes.length) card.appendChild(sub);
    return card;
  }
  function strong(t){ return h('b', { text:t }); }
  function todo(t){ return h('span', { class:'ov-todo', text:t }); }

  function ovBarList(host, items, valueOf, labelOf, amountOf){
    var max = items.reduce(function(m, it){ return Math.max(m, valueOf(it)); }, 0) || 1;
    var box = h('div', { class:'ov-rows' });
    items.forEach(function(it){
      var row = h('div', { class:'ov-row' },
        h('span', { class:'nm', text:labelOf(it) }),
        h('span', { class:'amt', text:amountOf(it) }));
      var bar = h('div', { class:'ov-bar' });
      bar.appendChild(h('span', { style:'width:' + Math.max(2, Math.round(valueOf(it) / max * 100)) + '%' }));
      row.appendChild(bar);
      box.appendChild(row);
    });
    host.appendChild(box);
  }

  async function renderOverview(nextOverview){
    var cards = document.getElementById('ov-cards');
    var body = document.getElementById('ov-body');
    var stamp = document.getElementById('ov-stamp');
    if (!cards || !body) return;
    var o;
    try { o = nextOverview || await store.overview(); }
    catch (e) {
      clear(cards); clear(body);
      /* Une route pas encore déployée n'est pas une panne de la console : le
         roster, lui, répond. On le dit et on laisse le reste travailler. */
      body.appendChild(h('p', { class:'ov-empty', text:
        (e && e.status === 403)
          ? 'Vue d’ensemble refusée : cette session n’a pas de droits opérateur.'
          : 'Vue d’ensemble indisponible (la route /api/admin/overview n’a pas répondu). La liste des clients ci-dessous reste à jour.' }));
      if (stamp) stamp.textContent = '';
      return;
    }

    shared.OVERVIEW_DATA = o;
    window.dispatchEvent(new CustomEvent('kiwi:operator-overview', {detail:o}));
    var c = o.clients || {}, g = o.gmv || {}, cities = o.cities || [];
    var situated = (c.stores || 0) - (o.untagged || 0);

    clear(cards);
    // 1 · Combien sont-ils.
    cards.appendChild(ovCard('Clients', fmt(c.accounts || 0), '', [
      strong(plural(c.stores || 0, 'établissement')),
      (c.suspended ? ' · ' : ''), (c.suspended ? todo(plural(c.suspended, 'compte suspendu', 'comptes suspendus')) : null),
      (c.new30 ? ' · ' + c.new30 + ' ce mois' : ''),
      (c.demo ? ' · ' + c.demo + ' démo' + (c.demo === 1 ? '' : 's') + ' hors comptes' : ''),
    ]));
    // 2 et 3 · Ce qu'ils encaissent, eux. Ce qu'ils nous versent ouvre la page (admin-workspace.js › revenue).
    cards.appendChild(ovCard('30 jours', big(g.d30 || 0), 'MAD', [
      strong(fmt(g.count30 || 0) + ' ventes'),
      (g.basket30 ? ' · panier ' + fmt(g.basket30) + ' MAD' : ''),
    ]));
    cards.appendChild(ovCard('7 jours', big(g.d7 || 0), 'MAD', [
      strong(plural(g.activeToday || 0, 'établissement')), ' aujourd’hui',
      (g.silent7 ? ' · ' : ''), (g.silent7 ? todo(g.silent7 + ' sans vente en 7 jours') : null),
    ]));
    // 4 · Où nous sommes.
    cards.appendChild(ovCard('Villes', fmt(cities.length), '', [
      (o.columns && o.columns.city === false)
        ? todo('localisation à compléter')
        : (o.untagged
            ? [strong(situated + '/' + (c.stores || 0)), ' situés · ', todo(o.untagged + ' à renseigner')]
            : [strong(situated + '/' + (c.stores || 0)), ' situés']),
    ].flat()));

    clear(body);

    // ── La courbe des trente jours ──────────────────────────────────────────
    var series = o.series || [];
    if (series.length){
      var peak = series.reduce(function(x, p){ return Math.max(x, p.amount || 0); }, 0) || 1;
      var spark = h('div', { class:'ov-spark' });
      series.forEach(function(p, i){
        var pct = Math.max(2, Math.round((p.amount || 0) / peak * 100));
        spark.appendChild(h('i', {
          class: (i === series.length - 1 ? 'on' : ''),
          style: 'height:' + pct + '%',
          title: p.d + ' · ' + fmt(p.amount || 0) + ' MAD',
        }));
      });
      body.appendChild(h('p', { class:'ov-h', text:'Encaissements de nos clients · 30 jours' }));
      body.appendChild(spark);
      body.appendChild(h('div', { class:'ov-axis' },
        h('span', { text:stampDay(series[0].d) }),
        h('span', { text:'pic ' + fmt(peak) + ' MAD' }),
        h('span', { text:'aujourd’hui' })));
    }

    // ── Villes · paliers ────────────────────────────────────────────────────
    var split = h('div', { class:'ov-split', style:'margin-top:22px' });
    /* Les barres portent le critère de TRI, et le titre le nomme. Sans ça,
       quatre villes à un établissement chacune affichent quatre barres pleines
       à côté de montants qui vont de 23 000 à 260 000 MAD — et la barre, qui
       compte des magasins, se lit comme si elle comparait de l'argent. */
    var left = h('div', null, h('p', { class:'ov-h', text:'Villes · par établissements' }));
    if (o.columns && o.columns.city === false){
      left.appendChild(h('p', { class:'ov-empty ov-todo', text:
        'Les localisations ne sont pas encore disponibles. Elles apparaîtront ici dès que les fiches commerciales pourront être complétées.' }));
    } else if (!cities.length){
      left.appendChild(h('p', { class:'ov-empty', text:
        'Aucun établissement situé pour l’instant. La ville se renseigne dans la fiche commerciale, en ouvrant « Gérer » sur un client.' }));
    } else {
      ovBarList(left, cities,
        function(x){ return x.stores; },
        function(x){ return x.city; },
        function(x){ return plural(x.stores, 'étab.', 'étab.') + ' · ' + big(x.gmv30) + ' MAD'; });
      if (o.untagged){
        left.appendChild(h('p', { class:'ov-note ov-todo', text:
          plural(o.untagged, 'établissement sans ville', 'établissements sans ville') +
          ' · ce classement ne les compte pas.' }));
      }
    }
    split.appendChild(left);

    body.appendChild(split);

    // ── Les cinq plus gros ──────────────────────────────────────────────────
    if ((o.top || []).length){
      var top = h('div', { class:'ov-top' }, h('p', { class:'ov-h', text:'Plus gros encaissements · 30 jours' }));
      var rows = h('div', { class:'ov-rows' });
      o.top.forEach(function(t){
        rows.appendChild(h('div', { class:'ov-row' },
          h('span', { class:'nm', text:t.name }),
          h('span', { class:'city', text:t.city || '·' }),
          h('span', { class:'amt', text:big(t.gmv30) + ' MAD' })));
      });
      top.appendChild(rows);
      body.appendChild(top);
    }

    /* La méthode, écrite sous les chiffres. Un tableau de bord qui ne dit pas
       ce qu'il compte se fait croire sur parole, et c'est comme ça qu'on prend
       une décision sur un périmètre qu'on n'avait pas compris. */
    var notes = ['Démos exclues.'];
    notes.push(o.voidAware ? 'Ventes sorties des livres exclues.'
                           : 'Les ventes de test ne peuvent pas encore être isolées sur cet environnement.');
    body.appendChild(h('p', { class:'ov-note', text:notes.join(' ') }));

    if (stamp) stamp.textContent = stampTime(o.now || Date.now());
  }
  function stampDay(iso){
    try { return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day:'numeric', month:'short' }); }
    catch(_) { return iso; }
  }
  function stampTime(ts){
    try { return new Date(ts).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }); }
    catch(_) { return ''; }
  }
  function planName(p){
    if (p === '·' || !p) return 'Sans palier';
    return p.charAt(0).toUpperCase() + p.slice(1);
  }

  async function renderClients(){
    var body = document.getElementById('cli-body');
    clear(body);
    var list = shared.ROSTER_LOADED ? shared.CRM_CLIENTS : await store.clients();
    shared.ROSTER_LOADED = true;
    shared.CRM_CLIENTS = list.slice();
    renderCrmHub(shared.CRM_CLIENTS);
    renderBillingAlerts(shared.CRM_CLIENTS);
    var allReal = list.filter(function(c){ return !isDemoClient(c); });
    var allDemos = list.filter(isDemoClient);
    /* La recherche. Un back-office qui tient dix-huit clients se lit d'un coup
       d'œil ; à cent, on cherche quelqu'un — par son enseigne, sa ville, son
       adresse ou sa clé. Le filtre porte sur l'ÉTABLISSEMENT, puis le
       regroupement par propriétaire est refait sur ce qui reste : chercher
       « Rabat » doit donner la boutique de Rabat, pas les deux magasins de son
       propriétaire dont l'autre est à Tanger. */
    var real = filterClients(allReal), demos = filterClients(allDemos);
    var groups = groupByOwner(real);
    period.summary(real);
    // Count CLIENTS and their STORES separately — with multi-shop merchants the
    // two numbers diverge, and "5 clients" for 3 people would be a lie.
    var multi = groups.filter(function(g){ return g.stores.length > 1; }).length;
    document.getElementById('cli-count').textContent = shared.CLI_Q
      ? (real.length + ' sur ' + allReal.length + ' établissements' +
         (demos.length ? ' · ' + demos.length + ' démo' + (demos.length === 1 ? '' : 's') : ''))
      : (groups.length + ' client' + (groups.length === 1 ? '' : 's') +
        (real.length !== groups.length ? ' · ' + real.length + ' établissements' : '') +
        (multi ? ' · ' + multi + ' multi-site' + (multi === 1 ? '' : 's') : '') +
        (demos.length ? ' · ' + demos.length + ' démo' + (demos.length === 1 ? '' : 's') : ''));

    groups.forEach(function(g){
      var many = g.stores.length > 1, rows = g.stores.map(function(c){ return clientRow(c, many); });
      if (many) body.appendChild(ownerRow(g, rows));
      rows.forEach(function(row){ body.appendChild(row); });
    });
    if (!real.length){
      body.appendChild(h('tr', null, h('td', { colspan:'7', style:'padding:20px 12px;color:var(--muted)' },
        shared.CLI_Q
          ? ('Aucun établissement ne correspond à « ' + shared.CLI_Q +' ». La recherche porte sur l’enseigne, la ville, le nom du contact, l’adresse e-mail et la clé.')
          : (allReal.length ? 'Aucun établissement pour ce filtre. Essayez « Tous ».' : 'Aucun client réel pour l’instant, les comptes créés par vos clients apparaîtront ici.'))));
    }

    // Demos are hidden by default under one collapsible band, so God-mode shows
    // only real clients unless you deliberately open the demo data.
    if (demos.length){
      var head = h('tr', null,
        h('td', { colspan:'7', style:'cursor:pointer;user-select:none;background:rgba(128,128,128,.12);color:var(--muted);font-weight:600;font-size:.8rem;letter-spacing:.02em' },
          (demosOpen ? '▾' : '▸') + '  Démos · ' + demos.length + '  (données de démonstration, pas des clients)'));
      head.firstChild.addEventListener('click', function(){ demosOpen = !demosOpen; renderClients(); });
      body.appendChild(head);
      if (demosOpen){
        demos.forEach(function(c){ var tr = clientRow(c); tr.style.opacity = '.68'; body.appendChild(tr); });
      }
    }
  }

  /* The établissement switcher. One client, several shops — and every control in
     this panel belongs to exactly one of them, so you must be able to see which,
     and move between them, without scrolling back up to the roster. */
  function renderStoreSwitch(c){
    var box = document.getElementById('store-switch');
    if (!box) return;
    // Remove the buttons but KEEP the lens node — it is a child of the container,
    // so clearing outright would delete the travelling highlight for good.
    [].slice.call(box.children).forEach(function(n){
      if (!n.classList || !n.classList.contains('kw-lens')) box.removeChild(n);
    });
    var shops = (c.shops && c.shops.length > 1) ? c.shops : null;
    box.hidden = !shops;
    if (!shops) return;
    shops.forEach(function(s){
      box.appendChild(h('button', {
        type:'button', 'data-lens-item':'', title: s.merchant,
        class: s.merchant === c.merchant ? 'on' : '',
        onClick: function(){ if (s.merchant !== c.merchant) select(s); },
      }, s.business || s.merchant));
    });
    // Place the lens now — layout is already settled, since the panel is unhidden
    // before this runs — and again on the next frame for the case where it isn't.
    // Not on rAF alone: a background tab never fires one, so the console opened
    // in a second tab would show no highlight until something was clicked.
    try {
      if (window.KiwiLens) {
        window.KiwiLens.refresh();
        requestAnimationFrame(function(){ window.KiwiLens.refresh(); });
      }
    } catch(_){}
  }

  async function select(c){
    shared.selected = c;
    // With one shop the header names it. With several, the switcher names them,
    // so the header names the PERSON instead — otherwise the shop is written
    // twice and whose it is, not at all.
    var owner = ((c.owner_name || c.name || '') + (c.owner ? ' · ' + c.owner : '')).trim();
    document.getElementById('sel-name').textContent =
      (c.siblings > 1 && owner) ? owner : (c.business || c.merchant);
    document.getElementById('manage').hidden = false;
    renderStoreSwitch(c);
    window.dispatchEvent(new CustomEvent('kiwi:operator-select', {detail:c}));
    renderClients();
    renderSubscription();
    await Promise.all([renderPins(), renderAttendanceLink(), later.renderFeatures(), later.renderBiz(), renderHealth(), later.renderAudit(), later.renderTestSales(), later.renderAccount()]);
    renderDanger();
    document.getElementById('manage').scrollIntoView({ behavior:'smooth', block:'start' });
  }

  /* Reposer le dossier. Rien n'est supprimé et rien n'est enregistré : on ferme
     la vue, la boutique et tout ce qu'elle contient restent intacts en base.
     Ce qui compte ici, c'est que `selected` redevienne null — tant qu'il pointe
     sur un client, chaque geste de la console vise ce client-là, et un panneau
     laissé ouvert derrière soi est la façon la plus simple d'agir sur la
     mauvaise boutique. */
  function deselect(){
    if (!shared.selected) return;
    shared.selected = null;
    window.dispatchEvent(new CustomEvent('kiwi:operator-close'));
    /* Les rendus déjà partis chercher leurs données reviendraient peindre dans
       un panneau fermé — et le prochain établissement ouvert hériterait des
       lignes du précédent, le temps d'un aller-retour serveur. */
    later.fresh('ts'); later.fresh('aud'); later.fresh('acct');
    shared.tsRows = []; shared.tsSel = {}; shared.tsOpen = '';

    document.getElementById('manage').hidden = true;
    var sw = document.getElementById('store-switch'); if (sw) sw.hidden = true;
    var bar = document.getElementById('ts-bar'); if (bar) bar.hidden = true;
    // Vidé, pas seulement masqué : un panneau caché qui garde les lignes du
    // client précédent les rendrait visibles une fraction de seconde au suivant.
    ['pin-list','feat-list','type-row','ts-lock','ts-list','ts-impact',
     'acct-lock','acct-body','health-grid','aud-list'].forEach(function(id){
      var n = document.getElementById(id); if (n) clear(n);
    });
    ['sel-name','ts-count','ts-err','pin-err','attendance-link','attendance-err','acct-sub','acct-err',
     'aud-count','health-checked','health-err'].forEach(function(id){
      var n = document.getElementById(id); if (n) n.textContent = '';
    });
    renderDanger();
    renderClients();   // retire le surlignage et rend « Gérer » à la ligne
    // Le focus revient à la recherche. Fermer un dossier remet l'adresse sur
    // #clients, mais la liste ne réapparaît qu'au hashchange qui suit : tant
    // qu'elle est masquée, focus() ne prend pas, on réessaie après ce
    // hashchange (une seconde au plus).
    function focusSearch(){
      var q=document.getElementById('cli-q');
      if(location.hash!=='#clients'||!q)return true;
      if(!q.getClientRects().length)return false;
      q.focus();return true;
    }
    requestAnimationFrame(function(){
      if(focusSearch())return;
      var once=function(){window.removeEventListener('hashchange',once);requestAnimationFrame(focusSearch);};
      window.addEventListener('hashchange',once);
      setTimeout(function(){window.removeEventListener('hashchange',once);},1000);
    });
  }

  // Le même geste ouvre et referme : recliquer la boutique déjà ouverte la ferme.
  function toggleSelect(c){
    if (shared.selected && shared.selected.merchant === c.merchant) deselect();
    else select(c);
  }

  function healthAge(ts){
    if (!ts) return 'jamais reçu';
    var sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (sec < 60) return 'il y a ' + sec + ' s';
    if (sec < 3600) return 'il y a ' + Math.round(sec / 60) + ' min';
    if (sec < 86400) return 'il y a ' + Math.round(sec / 3600) + ' h';
    return 'il y a ' + Math.round(sec / 86400) + ' j';
  }
  function healthCard(title, main, detail, level){
    return h('div', { class:'health-card' + (level ? ' ' + level : '') },
      h('b', null, title + ' · ' + main), h('span', null, detail));
  }
  async function renderHealth(){
    var grid = document.getElementById('health-grid'), err = document.getElementById('health-err');
    if (!grid || !shared.selected) return;
    clear(grid); grid.appendChild(h('p', {class:'empty'}, 'Diagnostic en cours…')); err.textContent = '';
    var target = shared.selected;
    try {
      var d = await store.health(target.merchant);
      if (shared.selected !== target) return;
      clear(grid);
      document.getElementById('health-checked').textContent = 'vérifié ' + healthAge(d.checked_ts);
      var ac = d.account || {}, sa = d.sales || {}, od = d.orders || {}, ch = d.channels || {};
      grid.appendChild(healthCard('Compte', ac.status || 'introuvable', ac.name || shared.selected.merchant, ac.status === 'suspended' ? 'bad' : (!d.account ? 'warn' : '')));
      grid.appendChild(healthCard('Ventes', (sa.last_24h || 0) + ' / 24 h', (sa.amount_24h || 0).toLocaleString('fr-FR') + ' MAD · dernière ' + healthAge(sa.last_ts), !d.sales ? 'bad' : (!sa.last_ts ? 'warn' : '')));
      grid.appendChild(healthCard('Données cloud', (d.documents && d.documents.total || 0) + ' documents', 'dernière synchro ' + healthAge(d.documents && d.documents.last_ts), !d.documents ? 'bad' : ''));
      grid.appendChild(healthCard('Historique d’appairage', d.pairing ? (d.pairing.total || 0) + ' appairage(s)' : 'Indisponible', 'Présence actuelle non mesurée · dernier ' + healthAge(d.pairing && d.pairing.last_ts), !d.pairing ? 'bad' : (!(d.pairing.total) ? 'warn' : '')));
      grid.appendChild(healthCard('Commandes', d.orders ? (od.pending || 0) + ' en attente' : 'Indisponible', !d.orders ? 'Source non disponible' : od.pending ? 'plus ancienne ' + healthAge(od.oldest_pending) : 'aucune commande en attente reçue', !d.orders ? 'bad' : od.pending && Date.now() - od.oldest_pending > 900000 ? 'bad' : (od.pending ? 'warn' : '')));
      grid.appendChild(healthCard('Canaux', (ch.active || 0) + ' actif(s)', ch.last_error ? 'dernier refus : ' + ch.last_error : 'dernière commande ' + healthAge(ch.last_ts), ch.last_error ? 'bad' : ''));
      grid.appendChild(healthCard('Équipe & clients', (d.staff && d.staff.total || 0) + ' accès', (d.customers && d.customers.total || 0) + ' clients · catalogue rév. ' + (d.catalog && d.catalog.rev || 0), (!d.staff || !d.customers) ? 'warn' : ''));
      if (d.missing && d.missing.length) {
        grid.appendChild(healthCard('Migrations', d.missing.length + ' manque(s)', d.missing.map(function(x){ return x.area; }).join(', '), 'bad'));
      }
    } catch(e) {
      if (shared.selected !== target) return;
      clear(grid); grid.appendChild(h('p', {class:'empty'}, 'Diagnostic indisponible.'));
      err.textContent = 'Le serveur n’a pas pu établir l’état de cet établissement.';
    }
  }

  // Danger zone — permanently delete the selected account. Guarded by a
  // type-the-name confirmation: the button only enables once the input matches
  // the établissement name (or its merchant key), so a stray click can't wipe a
  // client. Handlers are assigned (not addEventListener) so re-selecting a
  // different client rewires the same nodes without stacking listeners.
  /* Le panneau ne propose plus rien : il EXPLIQUE. Le serveur refuse la
     suppression (423) tant qu'elle ne peut pas emporter toutes les tables d'un
     client, et le formulaire « tapez le nom pour confirmer » qui vivait ici a
     été retiré avec son gestionnaire — il ne pouvait plus aboutir, et sa seule
     issue possible était « Échec de la suppression. », ce qui ne dit ni pourquoi
     ni quoi faire à la place.
     Il était déjà forcé à `hidden` : personne ne le voyait, mais son texte
     promettait encore « Supprime définitivement… Action irréversible » à qui
     l'aurait rouvert. Maintenant il se montre, et ce qu'il montre est vrai. */
  function renderDanger(){
    var zone = document.getElementById('danger-zone');
    if (!shared.selected) { if (zone) zone.hidden = true; return; }
    if (zone) zone.hidden = false;

    var name = shared.selected.business || shared.selected.merchant;
    var nameEl = document.getElementById('dz-name');
    if (nameEl) nameEl.textContent = name;

    // Un compte porte parfois plusieurs établissements : le dire ici évite de
    // laisser croire que « suspendre » ne toucherait que la boutique ouverte.
    var multi = document.getElementById('dz-multi');
    if (multi){
      var n = shared.selected.siblings || 1;
      multi.hidden = n < 2;
      multi.textContent = n < 2 ? '' :
        'Ce client tient ' + n + ' établissements sur le même compte. Une suspension les coupe tous les ' + n + ', pas seulement ' + name + '.';
    }
  }

  // The role list follows the selected client's type of activity. Re-rendered on
  // select and whenever the operator changes the type, keeping the operator's
  // current choice when that role exists in the new vertical (Caisse and Manager
  // survive a restaurant → boutique switch; Plongeur does not).
  function renderPinRoles(){
    var sel = document.getElementById('pin-role'); if (!sel) return;
    var keep = sel.value;
    clear(sel);
    var ids = rolesForType(shared.selected && shared.selected.type);
    ids.forEach(function(id){ sel.appendChild(h('option', { value:id }, roleLabel(id))); });
    sel.value = (ids.indexOf(keep) >= 0) ? keep : ids[0];
  }

  var pinsRenderGeneration = 0;
  async function renderPins(){
    var generation = ++pinsRenderGeneration;
    renderPinRoles();
    document.getElementById('pin-add').disabled = shared.SENIOR === false;
    var wrap = document.getElementById('pin-list'); clear(wrap);
    var target = shared.selected;
    if (!target) return;
    var pins;
    try { pins = await store.pins(target.merchant); }
    catch(_){if(shared.selected===target && generation===pinsRenderGeneration)wrap.appendChild(h('p',{class:'empty'},'Accès du personnel indisponibles. Réessayez.'));return;}
    if (shared.selected !== target || generation !== pinsRenderGeneration) return;
    if (!pins.length) { wrap.appendChild(h('p', { class:'empty' }, 'Aucun PIN, l’app utilise ses codes par défaut.')); return; }
    pins.forEach(function(p){
      wrap.appendChild(h('div', { class:'pin' },
        h('b', null, '••••'),
        h('span', { class:'role' }, roleLabel(p.role)),
        p.name ? h('span', { class:'nm', 'data-admin-raw':'' }, p.name) : null,
        h('span', { class:'spacer' }),
        h('button', { class:'mini danger', disabled:shared.SENIOR === false,
          onClick:async function(e){ var button=e.currentTarget; button.disabled=true; try { await store.delPin(target.merchant,p.id); if(shared.selected===target)renderPins(); } catch(error){ document.getElementById('pin-err').textContent=refused(error); button.disabled=false; } } }, 'Supprimer')
      ));
    }); if (window.KiwiAdminPinCodes) window.KiwiAdminPinCodes.enhance({ wrap:wrap, pins:pins, merchant:target.merchant, live:shared.LIVE, senior:shared.SENIOR, rerender:function(){ if (shared.selected===target) renderPins(); } });   // voir et changer un code (assets/admin-pin-codes.js)
  }

  async function renderAttendanceLink(){
    var input = document.getElementById('attendance-link');
    var err = document.getElementById('attendance-err');
    var copy = document.getElementById('attendance-copy');
    if (!input || !err || !copy || !shared.selected) return;
    input.value = 'Chargement…'; err.textContent = ''; copy.disabled = true;
    var merchant = shared.selected.merchant;
    try {
      var data = await store.attendanceLink(merchant);
      if (!shared.selected || shared.selected.merchant !== merchant) return;
      input.value = data.link || '';
      copy.disabled = !input.value;
    } catch (_) {
      if (!shared.selected || shared.selected.merchant !== merchant) return;
      input.value = '';
      err.textContent = 'Lien de pointage indisponible.';
    }
  }

  // Business-type selector — sourced from the client's onboarding, overridable by
  // the operator (God mode). Changing it swaps the module list below to the right
  // vertical, so a boutique never shows restaurant modules.
  function renderTypeRow(){
    var target = shared.selected;
    var row = document.getElementById('type-row'); if (!row) return; clear(row);
    var sel = h('select', { class:'type-select', 'aria-label':'Type d’activité' });
    sel.appendChild(h('option', { value:'' }, 'Type non défini,'));
    TYPES.forEach(function(t){ sel.appendChild(h('option', { value:t.id }, t.label)); });
    sel.value = shared.selected.type || '';
    sel.disabled = shared.SENIOR === false;
    var msg=h('p',{class:'err',role:'alert'});
    var retry=h('button',{class:'mini',type:'button',hidden:true},'Enregistrer');
    async function saveType(){
      if(retry.disabled)return; retry.disabled=true; msg.textContent='';
      var v = sel.value;
      try {
        await store.setType(target.merchant, v);
        if(shared.selected!==target)return;
        target.type = v;
        renderClients();         // roster reflects the new type
        renderPinRoles();         // staff roles switch to the new trade
        await later.renderFeatures();   // module set switches to the new vertical
        notify(v ? ('Type : ' + typeLabel(v) + ', modules adaptés.') : 'Type effacé.');
      } catch(e){ msg.textContent=refused(e);retry.hidden=false; }
      finally {retry.disabled=false;}
    }
    sel.addEventListener('change',saveType);
    sel.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();saveType();}});
    retry.onclick=saveType;
    row.appendChild(h('label', { class:'type-field' },
      h('span', { class:'type-lbl' }, 'Type d’activité'), sel));
    row.appendChild(msg);row.appendChild(retry); if (window.KiwiAdminCountry) window.KiwiAdminCountry.mount({ row:row, merchant:target.merchant, senior:shared.SENIOR });   // pays d'exploitation (assets/admin-country.js)
  }

  window.KiwiAdminConsoleCore = {
    shared: shared, later: later,
    store: store, ANNUAL_PRICE: ANNUAL_PRICE, TIER_PRICE: TIER_PRICE, fmt: fmt,
    agreedUnit: agreedUnit, agreedMonthly: agreedMonthly, planName: planName, notify: notify,
    renderClients: renderClients, renderOverview: renderOverview, refused: refused,
    isoToday: isoToday, addDaysIso: addDaysIso, addCycleIso: addCycleIso,
    renderTypeRow: renderTypeRow, clear: clear, h: h, modulesForType: modulesForType, api: api,
    CORE_MODULES: CORE_MODULES, CAISSE_MODES: CAISSE_MODES, CAISSE_ACTIONS: CAISSE_ACTIONS,
    ADDON_MODULES: ADDON_MODULES, VERTICAL_MODULES: VERTICAL_MODULES, OPTIN_MODULES: OPTIN_MODULES,
    MOCK_REASONS: MOCK_REASONS, ago: ago, renderPins: renderPins, deselect: deselect,
    renderHealth: renderHealth, MOCK_ALLOWED: MOCK_ALLOWED, renderMode: renderMode,
    renderUnavailable: renderUnavailable, renderAttendanceLink: renderAttendanceLink, select: select,
    openDashboard: openDashboard
  };
})();
