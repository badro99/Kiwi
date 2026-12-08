/* assets/admin/console.js · la console opérateur (kiwi-admin.html) : le magasin /api/admin,
   le rendu et le câblage. Tiré tel quel du script en ligne de la page ; les outils, le registre
   des métiers et la démo locale viennent de assets/admin/console-kit.js, chargé juste avant. */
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
    mockSales = kit.mockSales, mockImpact = kit.mockImpact, isDemoClient = kit.isDemoClient;
  // ── store: real /api/admin/* in production; mock only on an explicit local dev
  // environment. A production API failure must never replace real clients with
  // plausible seeded records: support must see the outage and be unable to act.
  var LIVE = null; // null=unknown, true/false once probed
  var BACKEND_DOWN = false;

  /* Toute route privilégiée passe par le propriétaire unique (assets/admin-api.js). */
  async function api(path, opts){
    /* Un geste qui écrit invalide la liste même quand sa réponse se perd : le serveur
       a peut-être appliqué, et la relecture doit alors aller au serveur, pas au cache. */
    try { return await window.KiwiAdminApi.request(path, opts); }
    finally { if (opts && opts.method && opts.method !== 'GET') ROSTER_LOADED = false; }
  }

  var ROSTER_LOADED = false, ROSTER_AT = 0, OVERVIEW_DATA = null, REFRESH_BUSY = false, METRICS_BUSY = false;
  var store = {
    async clients(){
      if (LIVE) {
        var r = await api('/clients');
        /* La console apprend son propre niveau de droits en même temps que le
           roster : lire, tout opérateur ; agir sur les livres et les accès, un
           code opérateur nommé. Voir isSeniorOperator() côté serveur. */
        if (typeof r.senior === 'boolean') SENIOR = r.senior;
        MAIL_OK = !!r.mail;
        ROSTER_AT = r.now || Date.now();
        return r.clients;
      }
      /* En démo il n'y a pas de code opérateur du tout : on ne fait pas semblant
         d'être bridé, sinon les parcours ne s'exercent jamais avant la prod. */
      SENIOR = true; MAIL_OK = false;
      return mock().clients;
    },
    async pins(merchant){
      if (LIVE) { return (await api('/pins?merchant=' + encodeURIComponent(merchant))).pins; }
      return (mock().pins[merchant] || []);
    },
    async attendanceLink(merchant){
      if (LIVE) return api('/attendance-link?merchant=' + encodeURIComponent(merchant));
      return { ok:true, merchant:merchant, link:location.origin + '/kiwi-serveur?pointage=demo-' + encodeURIComponent(merchant) };
    },
    async addPin(merchant, pin, name, role, replaceOwner){
      if (LIVE) { return (await api('/pins', { method:'POST', body:JSON.stringify({ merchant:merchant, pin:pin, name:name, role:role, replaceOwner:replaceOwner === true }) })).pin; }
      var m = mock(); (m.pins[merchant] = m.pins[merchant] || []);
      if (m.pins[merchant].some(function(p){ return p.pin === pin; })) { var e=new Error('dupe'); e.body={error:'pin-exists'}; throw e; }
      var rec = { id:'mk'+Date.now(), pin:pin, name:name, role:role }; m.pins[merchant].push(rec); saveMock(m); return rec;
    },
    async delPin(merchant, id){
      if (LIVE) { return api('/pins?id=' + encodeURIComponent(id), { method:'DELETE' }); }
      var m = mock(); m.pins[merchant] = (m.pins[merchant]||[]).filter(function(p){ return p.id !== id; }); saveMock(m);
    },
    async config(merchant){
      if (LIVE) { return (await api('/config?merchant=' + encodeURIComponent(merchant))).features; }
      return (mock().features[merchant] || {});
    },
    async setConfig(merchant, features, plan){
      if (LIVE) { return api('/config', { method:'PUT', body:JSON.stringify({ merchant:merchant, features:features, plan:plan }) }); }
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
      if (LIVE) return api('/overview');
      return mockOverview();
    },
    /* La fiche commerciale d'un établissement : sa ville, et le montant convenu
       s'il y en a un. Elle voyage avec la configuration (même table, même
       route) — deux renseignements d'opérateur ne justifiaient pas une
       troisième table ni un troisième appel. */
    async biz(merchant){
      if (LIVE) {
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
      if (LIVE) {
        var features = await store.config(merchant);
        var p = (plan !== undefined) ? plan : ((selected && selected.merchant === merchant && selected.plan) || '');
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
      if (LIVE) {
        try { return (await api('/audit?merchant=' + encodeURIComponent(merchant))).entries || []; }
        catch(_) { return []; }   // endpoint pas encore déployé → panneau vide, pas d'erreur
      }
      return ((mock().audit || {})[merchant] || []);
    },
    async health(merchant){
      if (LIVE) return api('/health?merchant=' + encodeURIComponent(merchant));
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
      if (LIVE) {
        var features = await store.config(merchant);
        var plan = (selected && selected.merchant === merchant && selected.plan) || '';
        return api('/config', { method:'PUT', body:JSON.stringify({ merchant:merchant, features:features, plan:plan, type:type }) });
      }
      var m = mock(); (m.clients || []).forEach(function(c){ if (c.merchant === merchant) c.type = type; }); saveMock(m);
      return { ok:true };
    },
    async operators(){
      if (LIVE) { return (await api('/operators')).operators; }
      return mock().operators;
    },
    async addOperator(label, code){
      if (LIVE) { return (await api('/operators', { method:'POST', body:JSON.stringify({ label:label, code:code }) })).operator; }
      var m = mock(); var rec = { id:'mo'+Date.now(), label:label, created_ts:Date.now() }; m.operators.push(rec); saveMock(m); return rec;
    },
    async delOperator(id){
      if (LIVE) { return api('/operators?id=' + encodeURIComponent(id), { method:'DELETE' }); }
      var m = mock(); m.operators = m.operators.filter(function(o){ return o.id !== id; }); saveMock(m);
    },
    /* ── Ventes de test ──────────────────────────────────────────────────── */
    async sales(merchant, f){
      var qs = '/sales?merchant=' + encodeURIComponent(merchant);
      Object.keys(f || {}).forEach(function(k){
        if (f[k] !== '' && f[k] != null) qs += '&' + k + '=' + encodeURIComponent(f[k]);
      });
      if (LIVE) return api(qs);
      return { sales: mockSales(merchant, f), reasons: MOCK_REASONS };
    },
    async saleImpact(merchant, ids){
      if (LIVE) return api('/sales?impact=1&merchant=' + encodeURIComponent(merchant) + '&ids=' + encodeURIComponent(ids.join(',')));
      return mockImpact(merchant, ids);
    },
    async applySales(merchant, ids, action, reason, note, force){
      if (LIVE) return api('/sales', { method:'POST', body:JSON.stringify({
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
      if (LIVE) return api('/account?merchant=' + encodeURIComponent(merchant) +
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
      if (LIVE) return api('/account', { method:'PUT', body:JSON.stringify(payload) });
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
      if (LIVE) return api('/reset?accountId=' + encodeURIComponent(accountId));
      return { canSend:true, lastSent:0, retryAfter:0, mail:false };
    },
    async sendReset(accountId, merchant){
      if (LIVE) return api('/reset', { method:'POST', body:JSON.stringify({ accountId:accountId, merchant:merchant }) });
      var e = new Error('mail'); e.status = 503; e.body = { error:'mail-unconfigured' }; throw e;
    },
    async setStatus(email, status){
      if (LIVE) { return api('/clients', { method:'PATCH', body:JSON.stringify({ email:email, status:status }) }); }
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
      if (LIVE) { return api('/clients', { method:'PATCH', body:JSON.stringify({ merchant:merchant, status:status }) }); }
      var m = mock();
      (m.clients || []).forEach(function(c){ if (c.merchant === merchant) c.store_status = status; });
      saveMock(m);
      return { ok:true };
    },
    async deleteClient(merchant, email){
      if (LIVE) {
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
  var selected = null;
  /* null = pas encore su ; true = code opérateur nommé (peut agir) ;
     false = entré par l'accès équipe partagé (peut regarder). */
  var SENIOR = null;
  var MAIL_OK = false;

  function renderMode(){
    var b = document.getElementById('mode-badge');
    b.textContent = BACKEND_DOWN ? 'Indisponible' : (LIVE ? 'Live · D1' : 'Démo locale');
    b.className = 'badge' + (LIVE ? '' : ' mock');
  }

  function renderUnavailable(){
    selected = null;
    document.getElementById('manage').hidden = true;
    document.getElementById('cli-count').textContent = 'service indisponible';
    var body = document.getElementById('cli-body'); clear(body);
    body.appendChild(h('tr', null,
      h('td', { colspan:'7', style:'padding:30px 18px;color:var(--warn);font-weight:600;line-height:1.55' },
        'Impossible de charger les données réelles. Aucune donnée de démonstration n’est affichée et aucune action client n’est autorisée. Vérifiez le service puis utilisez Rafraîchir.')));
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
  var CLI_Q = '';
  var CRM_FILTER = 'all';
  var CRM_SORT = 'recent';
  var CRM_CLIENTS = [];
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
      if (CRM_FILTER === 'pending' && !pending) return false;
      if (CRM_FILTER === 'suspended' && !suspended) return false;
      if (CRM_FILTER === 'active' && (pending || suspended)) return false;
      if (!CLI_Q) return true;
      var q = foldText(CLI_Q);
      return foldText([c.business, c.city, c.name, c.email, c.owner, c.owner_name,
                       c.owner_business, c.merchant, c.plan, typeLabel(c.type)].join(' ')).indexOf(q) >= 0;
    });
    filtered.sort(function(a,b){
      if (CRM_SORT === 'name') return String(a.business || a.merchant).localeCompare(String(b.business || b.merchant), 'fr');
      if (CRM_SORT === 'revenue') return (b.today_amount || 0) - (a.today_amount || 0);
      return (b.last_ts || 0) - (a.last_ts || 0);
    });
    return filtered;
  }

  function renderCrmHub(rows){
    window.dispatchEvent(new CustomEvent('kiwi:operator-data', {detail:{clients:rows,now:ROSTER_AT,live:LIVE}}));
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
      g.amount = g.stores.reduce(function(s,c){ return s + (c.today_amount||0); }, 0);
      g.count  = g.stores.reduce(function(s,c){ return s + (c.today_count||0); }, 0);
      g.last   = g.stores.reduce(function(s,c){ return Math.max(s, c.last_ts||0); }, 0);
    });
    return order;
  }

  /* The band above a multi-store client: who they are, and the whole account's
     day. Deliberately not clickable — there is nothing to "manage" at account
     level, every setting belongs to one shop. */
  function ownerRow(g){
    var c = g.head;
    var live = g.last && (Date.now() - g.last < 1000*60*15);
    var mail = c.owner || c.email || '';
    var who = c.owner_name || c.name || mail || c.owner_business || '·';
    var tr = h('tr', { class:'owner-row' + (c.status === 'suspended' ? ' suspended' : '') },
      h('td', { colspan:'3' },
        h('div', { class:'who' }, who,
          c.status === 'suspended' ? h('span', { class:'sus-badge' }, 'suspendu') : null),
        mail ? h('div', { class:'mail' }, mail) : null),
      h('td', { class:'num' }, fmt(g.amount) + ' MAD'),
      h('td', { class:'num' }, String(g.count)),
      h('td', null, h('span', { class:'online' + (live?' live':'') }, h('span', { class:'d' }), ago(g.last))),
      h('td', null, h.apply(null, ['div', { class:'row-actions' },
        h('span', { class:'count-chip' }, g.stores.length + ' établissements')].concat(
        /* Le geste qui porte sur le COMPTE vit ici, sur la bande du compte. Il
           était sur chaque ligne d'établissement, où il donnait l'impression de
           ne fermer que cette boutique-là alors qu'il coupait le login et donc
           toutes. Nommer ce qu'on ferme est la moitié du correctif. */
        mail ? [h('button', { class:'mini' + (c.status === 'suspended' ? ' warn' : ''),
          disabled: SENIOR === false,
          onClick:function(e){ e.stopPropagation(); toggleSuspend(c); } },
          c.status === 'suspended' ? 'Réactiver le compte' : 'Suspendre le compte')] : [])))
    );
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
    var open = !!(selected && selected.merchant === c.merchant);
    var secondary = [
      h('button', { class:'mini', title:'Chiffres masqués, aucune écriture', onClick:function(e){ e.stopPropagation(); openPrivateDashboard(c.merchant); } }, 'Vue confidentielle'),
      h('button', { class:'mini', onClick:function(e){ e.stopPropagation(); openCaisse(c); } }, 'Accéder à la caisse'),
      // Named operator only: the key is imputable, capped at 7 days, and the
      // owner sees it on the same page (functions/api/agent/keys.js).
      h('button', { class:'mini', disabled: SENIOR === false,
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
      disabled: SENIOR === false || accountOff,
      title: accountOff ? 'Le compte entier est suspendu · réactivez-le d’abord.' : '',
      onClick:function(e){ e.stopPropagation(); toggleStoreSuspend(c); } },
      storeOff ? 'Rouvrir' : 'Fermer'));
    if (subscriptionPending) secondary.unshift(h('button', { class:'mini', disabled:SENIOR === false,
      onClick:function(e){ e.stopPropagation(); activateSubscription(c); } }, 'Activer abonnement'));
    /* La suppression d'un établissement existe désormais, et seulement celle-là :
       son périmètre est exactement ce que porte son slug, donc il se borne. Elle
       est irréversible, gardée par le code opérateur nommé, et demande de
       recopier le slug — voir functions/api/admin/clients.js › onRequestDelete. */
    secondary.push(h('button', { class:'mini danger', disabled: SENIOR === false,
      onClick:function(e){ e.stopPropagation(); askDeleteStore(c); } }, 'Supprimer'));

    var actions = [
      h('button', { class:'mini crm-primary', onClick:function(e){ e.stopPropagation(); openDashboard(c.merchant); } }, 'Ouvrir'),
      h('button', { class:'mini crm-manage', onClick:function(e){ e.stopPropagation(); toggleSelect(c); } },
        open ? 'Refermer' : 'Gérer'),
      h('details', { class:'action-menu', onClick:function(e){ e.stopPropagation(); } },
        h('summary', { title:'Plus d’actions', 'aria-label':'Plus d’actions pour ' + (c.business || c.merchant) }, '···'),
        h.apply(null, ['div', { class:'action-pop' }].concat(secondary)))
    ];

    var cls = (selected && selected.merchant === c.merchant) ? 'sel' : '';
    if (suspended) cls += (cls ? ' ' : '') + 'suspended';
    if (inGroup) cls += (cls ? ' ' : '') + 'store-row';
    var tr = h('tr', { class: cls },
      h('td', null, h('div', { class:'merchant-title' }, c.business || c.merchant,
                      storeOff ? h('span', { class:'sus-badge' }, 'fermé') : null,
                      subscriptionPending ? h('span', { class:'sus-badge' }, 'abonnement à valider') : null,
                      (accountOff && !inGroup) ? h('span', { class:'sus-badge' }, 'compte suspendu') : null),
                    /* Le métier, et la ville quand elle est renseignée. La ville
                       est ce sur quoi on cherche le plus souvent après le nom —
                       « qui avons-nous à Tanger » — donc elle se lit sur la
                       ligne, pas seulement dans le panneau de gestion. */
                    h('div', { class:'merchant-meta' },
                      c.type ? h('span', { class:'type-chip' }, typeLabel(c.type) || c.type) : null,
                      c.city ? h('span', { class:'city-chip' }, c.city) : null,
                      h('code', null, c.merchant)),
                    // The contact sits on the band when the client has several
                    // shops — repeating it on every row would bury the one thing
                    // that differs between them, which is the shop itself.
                    (!inGroup && c.name) ? h('div', { class:'nm', style:'color:var(--muted);font-size:.78rem' }, c.name + (c.email ? ' · ' + c.email : '')) : null),
      h('td', null, h('code', { style:'font-family:var(--mono);font-size:.82rem;color:var(--muted)' }, c.merchant)),
      h('td', null, c.requested_plan ? h('div', null, 'Offre demandée', ' · ', c.requested_plan, c.requested_period ? ' · ' : '', c.requested_period === 'annual' ? 'Annuel' : c.requested_period === 'monthly' ? 'Mensuel' : '', ' · ', 'À confirmer') : null, c.plan ? h('span', { class:'plan ' + c.plan }, c.plan) : h('span', { class:'plan' }, '·')),
      h('td', { class:'num' }, fmt(c.today_amount) + ' MAD'),
      h('td', { class:'num' }, String(c.today_count || 0)),
      h('td', null, h('span', { class:'online' + (live?' live':'') }, h('span', { class:'d' }), ago(c.last_ts))),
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
      if (selected && selected.merchant === c.merchant) selected = c;
      renderSubscription(); await renderClients();
      notify('Abonnement activé pour cet établissement. Les actions sont maintenant ouvertes.');
    } catch(e){ notify('Échec : ' + ((e && e.body && e.body.error) || (e && e.message) || 'erreur')); }
  }

  async function pauseSubscription(c){
    try {
      await store.setStoreStatus(c.merchant, 'pending');
      c.store_status = 'pending'; c.subscription = 'pending';
      if (selected && selected.merchant === c.merchant) selected = c;
      renderSubscription(); await renderClients();
      notify('Abonnement remis en attente. Le client peut explorer sans agir.');
    } catch(e){ notify('Échec : ' + ((e && e.body && e.body.error) || (e && e.message) || 'erreur')); }
  }

  function renderSubscription(){
    var title=document.getElementById('subscription-title'), copy=document.getElementById('subscription-copy'), btn=document.getElementById('subscription-action');
    if(!title||!copy||!btn||!selected)return;
    var pending=selected.store_status==='pending'||selected.subscription==='pending';
    title.className=pending?'pending':'active';
    title.textContent=pending?'Abonnement en attente':'Abonnement actif';
    copy.textContent=pending
      ? 'Onboarding terminé. Le client peut explorer ; ajouts, exports et écritures restent verrouillés.'
      : 'Cet établissement peut utiliser ses fonctionnalités et enregistrer des opérations.';
    btn.disabled=SENIOR===false;
    btn.textContent=pending?'Activer cet établissement':'Remettre en attente';
    btn.onclick=function(){ pending?activateSubscription(selected):pauseSubscription(selected); };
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

    OVERVIEW_DATA = o;
    window.dispatchEvent(new CustomEvent('kiwi:operator-overview', {detail:o}));
    var c = o.clients || {}, g = o.gmv || {}, m = o.mrr || {}, cities = o.cities || [];
    var situated = (c.stores || 0) - (o.untagged || 0);

    clear(cards);
    // 1 · Combien sont-ils.
    cards.appendChild(ovCard('Clients', fmt(c.accounts || 0), '', [
      strong(plural(c.stores || 0, 'établissement')),
      (c.suspended ? ' · ' : ''), (c.suspended ? todo(plural(c.suspended, 'compte suspendu', 'comptes suspendus')) : null),
      (c.new30 ? ' · ' + c.new30 + ' ce mois' : ''),
      (c.demo ? ' · ' + c.demo + ' démo' + (c.demo === 1 ? '' : 's') + ' hors comptes' : ''),
    ]));
    // 2 · Ce qu'ils nous versent.
    cards.appendChild(ovCard('MRR configuré', big(m.total || 0), 'MAD / mois', [
      'tarifs enregistrés, hors essais et accès en attente',
      (m.customStores ? ' · ' + m.customStores + ' sur devis' : ''),
      (m.untariffed ? ' · ' : ''),
      (m.untariffed ? todo(plural(m.untariffed, 'sans tarif')) : null),
      (m.suspended ? ' · ' : ''),
      (m.suspended ? todo(plural(m.suspended, 'suspendu', 'suspendus') + ' (−' + fmt(m.suspendedAmount || 0) + ')') : null),
    ]));
    // 3 · Ce qu'ils encaissent, eux.
    cards.appendChild(ovCard('Leurs encaissements', big(g.d30 || 0), 'MAD', [
      '30 jours · ', strong(fmt(g.count30 || 0) + ' ventes'),
      (g.basket30 ? ' · panier ' + fmt(g.basket30) + ' MAD' : ''),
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

    var right = h('div', null, h('p', { class:'ov-h', text:'Paliers · par MRR' }));
    var tiers = (m.tiers || []).filter(function(t){ return t.stores; });
    if (!tiers.length){
      right.appendChild(h('p', { class:'ov-empty', text:'Aucun palier renseigné.' }));
    } else {
      ovBarList(right, tiers,
        function(t){ return t.amount || t.stores; },
        function(t){ return planName(t.plan); },
        function(t){
          var bits = ['×' + t.stores];
          if (t.amount) bits.push(fmt(t.amount) + ' MAD');
          if (t.untariffed) bits.push(t.untariffed + ' sans tarif');
          if (t.suspended) bits.push(t.suspended + ' susp.');
          return bits.join(' · ');
        });
    }
    split.appendChild(right);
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
    notes.push('MRR = montant convenu quand il est saisi, sinon le tarif du palier (basic 150 · plus 300 · pro 399 · ultra 1 499). Ultimate est sur devis : sans montant saisi, l’établissement est compté « sans tarif », pas zéro.');
    notes.push('Suspendus retirés du MRR.');
    body.appendChild(h('p', { class:'ov-note', text:notes.join(' ') }));

    if (stamp) stamp.textContent = 'au ' + stampTime(o.now || Date.now());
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
    var list = ROSTER_LOADED ? CRM_CLIENTS : await store.clients();
    ROSTER_LOADED = true;
    CRM_CLIENTS = list.slice();
    renderCrmHub(CRM_CLIENTS);
    renderBillingAlerts(CRM_CLIENTS);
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
    // Count CLIENTS and their STORES separately — with multi-shop merchants the
    // two numbers diverge, and "5 clients" for 3 people would be a lie.
    var multi = groups.filter(function(g){ return g.stores.length > 1; }).length;
    document.getElementById('cli-count').textContent = CLI_Q
      ? (real.length + ' sur ' + allReal.length + ' établissements' +
         (demos.length ? ' · ' + demos.length + ' démo' + (demos.length === 1 ? '' : 's') : ''))
      : (groups.length + ' client' + (groups.length === 1 ? '' : 's') +
        (real.length !== groups.length ? ' · ' + real.length + ' établissements' : '') +
        (multi ? ' · ' + multi + ' multi-site' + (multi === 1 ? '' : 's') : '') +
        (demos.length ? ' · ' + demos.length + ' démo' + (demos.length === 1 ? '' : 's') : ''));

    groups.forEach(function(g){
      if (g.stores.length > 1) body.appendChild(ownerRow(g));
      g.stores.forEach(function(c){ body.appendChild(clientRow(c, g.stores.length > 1)); });
    });
    if (!real.length){
      body.appendChild(h('tr', null, h('td', { colspan:'7', style:'padding:20px 12px;color:var(--muted)' },
        CLI_Q
          ? ('Aucun établissement ne correspond à « ' + CLI_Q +' ». La recherche porte sur l’enseigne, la ville, le nom du contact, l’adresse e-mail et la clé.')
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
    selected = c;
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
    await Promise.all([renderPins(), renderAttendanceLink(), renderFeatures(), renderBiz(), renderHealth(), renderAudit(), renderTestSales(), renderAccount()]);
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
    if (!selected) return;
    selected = null;
    window.dispatchEvent(new CustomEvent('kiwi:operator-close'));
    /* Les rendus déjà partis chercher leurs données reviendraient peindre dans
       un panneau fermé — et le prochain établissement ouvert hériterait des
       lignes du précédent, le temps d'un aller-retour serveur. */
    fresh('ts'); fresh('aud'); fresh('acct');
    tsRows = []; tsSel = {}; tsOpen = '';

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
    if (selected && selected.merchant === c.merchant) deselect();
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
    if (!grid || !selected) return;
    clear(grid); grid.appendChild(h('p', {class:'empty'}, 'Diagnostic en cours…')); err.textContent = '';
    var target = selected;
    try {
      var d = await store.health(target.merchant);
      if (selected !== target) return;
      clear(grid);
      document.getElementById('health-checked').textContent = 'vérifié ' + healthAge(d.checked_ts);
      var ac = d.account || {}, sa = d.sales || {}, od = d.orders || {}, ch = d.channels || {};
      grid.appendChild(healthCard('Compte', ac.status || 'introuvable', ac.name || selected.merchant, ac.status === 'suspended' ? 'bad' : (!d.account ? 'warn' : '')));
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
      if (selected !== target) return;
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
    if (!selected) { if (zone) zone.hidden = true; return; }
    if (zone) zone.hidden = false;

    var name = selected.business || selected.merchant;
    var nameEl = document.getElementById('dz-name');
    if (nameEl) nameEl.textContent = name;

    // Un compte porte parfois plusieurs établissements : le dire ici évite de
    // laisser croire que « suspendre » ne toucherait que la boutique ouverte.
    var multi = document.getElementById('dz-multi');
    if (multi){
      var n = selected.siblings || 1;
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
    var ids = rolesForType(selected && selected.type);
    ids.forEach(function(id){ sel.appendChild(h('option', { value:id }, roleLabel(id))); });
    sel.value = (ids.indexOf(keep) >= 0) ? keep : ids[0];
  }

  var pinsRenderGeneration = 0;
  async function renderPins(){
    var generation = ++pinsRenderGeneration;
    renderPinRoles();
    document.getElementById('pin-add').disabled = SENIOR === false;
    var wrap = document.getElementById('pin-list'); clear(wrap);
    var target = selected;
    if (!target) return;
    var pins;
    try { pins = await store.pins(target.merchant); }
    catch(_){if(selected===target && generation===pinsRenderGeneration)wrap.appendChild(h('p',{class:'empty'},'Accès du personnel indisponibles. Réessayez.'));return;}
    if (selected !== target || generation !== pinsRenderGeneration) return;
    if (!pins.length) { wrap.appendChild(h('p', { class:'empty' }, 'Aucun PIN, l’app utilise ses codes par défaut.')); return; }
    pins.forEach(function(p){
      wrap.appendChild(h('div', { class:'pin' },
        h('b', null, '••••'),
        h('span', { class:'role' }, roleLabel(p.role)),
        p.name ? h('span', { class:'nm', 'data-admin-raw':'' }, p.name) : null,
        h('span', { class:'spacer' }),
        h('button', { class:'mini danger', disabled:SENIOR === false,
          onClick:async function(e){ var button=e.currentTarget; button.disabled=true; try { await store.delPin(target.merchant,p.id); if(selected===target)renderPins(); } catch(error){ document.getElementById('pin-err').textContent=refused(error); button.disabled=false; } } }, 'Supprimer')
      ));
    }); if (window.KiwiAdminPinCodes) window.KiwiAdminPinCodes.enhance({ wrap:wrap, pins:pins, merchant:target.merchant, live:LIVE, senior:SENIOR, rerender:function(){ if (selected===target) renderPins(); } });   // voir et changer un code (assets/admin-pin-codes.js)
  }

  async function renderAttendanceLink(){
    var input = document.getElementById('attendance-link');
    var err = document.getElementById('attendance-err');
    var copy = document.getElementById('attendance-copy');
    if (!input || !err || !copy || !selected) return;
    input.value = 'Chargement…'; err.textContent = ''; copy.disabled = true;
    var merchant = selected.merchant;
    try {
      var data = await store.attendanceLink(merchant);
      if (!selected || selected.merchant !== merchant) return;
      input.value = data.link || '';
      copy.disabled = !input.value;
    } catch (_) {
      if (!selected || selected.merchant !== merchant) return;
      input.value = '';
      err.textContent = 'Lien de pointage indisponible.';
    }
  }

  // Business-type selector — sourced from the client's onboarding, overridable by
  // the operator (God mode). Changing it swaps the module list below to the right
  // vertical, so a boutique never shows restaurant modules.
  function renderTypeRow(){
    var target = selected;
    var row = document.getElementById('type-row'); if (!row) return; clear(row);
    var sel = h('select', { class:'type-select', 'aria-label':'Type d’activité' });
    sel.appendChild(h('option', { value:'' }, 'Type non défini,'));
    TYPES.forEach(function(t){ sel.appendChild(h('option', { value:t.id }, t.label)); });
    sel.value = selected.type || '';
    sel.disabled = SENIOR === false;
    var msg=h('p',{class:'err',role:'alert'});
    var retry=h('button',{class:'mini',type:'button',hidden:true},'Enregistrer');
    async function saveType(){
      if(retry.disabled)return; retry.disabled=true; msg.textContent='';
      var v = sel.value;
      try {
        await store.setType(target.merchant, v);
        if(selected!==target)return;
        target.type = v;
        renderClients();         // roster reflects the new type
        renderPinRoles();         // staff roles switch to the new trade
        await renderFeatures();   // module set switches to the new vertical
        notify(v ? ('Type : ' + typeLabel(v) + ', modules adaptés.') : 'Type effacé.');
      } catch(e){ msg.textContent=refused(e);retry.hidden=false; }
      finally {retry.disabled=false;}
    }
    sel.addEventListener('change',saveType);
    sel.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();saveType();}});
    retry.onclick=saveType;
    row.appendChild(h('label', { class:'type-field' },
      h('span', { class:'type-lbl' }, 'Type d’activité'), sel));
    row.appendChild(msg);row.appendChild(retry); if (window.KiwiAdminCountry) window.KiwiAdminCountry.mount({ row:row, merchant:target.merchant, senior:SENIOR });   // pays d'exploitation (assets/admin-country.js)
  }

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
    var target = selected;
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
    if (!city || !mrr || !save || !selected) return;
    err.textContent = '';

    var b;
    try { b = await store.biz(target.merchant); }
    catch (_) { if(selected===target){err.textContent='Fiche indisponible. Réessayez avant de modifier les conditions.';save.disabled=true;}return; }
    if (selected !== target) return;

    city.value = b.city || '';
    mrr.value = (b.mrr == null ? '' : String(b.mrr));
    if (planSel) planSel.value = (selected.plan || '').toLowerCase();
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
    var readOnly = SENIOR === false;
    city.disabled = mrr.disabled = save.disabled = noColumn || readOnly;
    if (planSel) planSel.disabled = readOnly;
    [kind,cycle,subStart,subEnd,trialDays,trialStart,trialEnd].forEach(function(el){el.disabled=noColumn||readOnly;});

    var plan = (selected.plan || '').toLowerCase();
    var listed = (b.billingCycle === 'annual' && ANNUAL_PRICE[plan]) || TIER_PRICE[plan] || null;
    var vCount = selected.account_venues || 1;
    var vText = vCount > 1 ? (' · ' + window.KiwiAdminI18n.text(vCount + ' établissements')) : '';
    state.textContent = (b.city
      ? (b.city + (b.mrr != null ? ' · ' + window.KiwiAdminI18n.text(fmt(b.mrr) + agreedUnit(b.billingCycle))
          + (b.billingCycle === 'annual' && b.mrr > 0 ? ' · ' + window.KiwiAdminI18n.text('≈ ' + fmt(agreedMonthly(b.mrr, 'annual')) + ' MAD/mois') : '') : ''))
      : window.KiwiAdminI18n.text('ville non renseignée')) + vText;
    if (selected.requested_plan) state.textContent += ' · ' + window.KiwiAdminI18n.text('Offre demandée') + ' : ' + selected.requested_plan + (selected.requested_period ? ' · ' + window.KiwiAdminI18n.text(selected.requested_period === 'annual' ? 'Annuel' : 'Mensuel') : '') + ' · ' + window.KiwiAdminI18n.text('À confirmer');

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
    if (!selected) return;
    var target = selected;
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
    var nextPlan = planSel ? planSel.value.trim() : (selected.plan || '');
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
      if(selected!==target)return;
      /* Une base sans les colonnes accepte l'enregistrement des MODULES et
         laisse tomber la ville. Le dire : « enregistré » sur un geste à moitié
         fait est le mensonge le plus coûteux d'une console d'assistance. */
      if (r && r.columns && r.columns.city === false){
        err.textContent = 'Modules enregistrés, mais la ville et le montant n’ont PAS été retenus : les colonnes manquent sur cette base.';
        return;
      }
      selected.city = city.value.trim();
      selected.plan = nextPlan;
      selected.subscription_kind=kind; selected.billing_cycle=cycle;
      selected.subscription_start=lifecycle.subscriptionStart; selected.subscription_end=lifecycle.subscriptionEnd;
      selected.trial_start=lifecycle.trialStart; selected.trial_end=lifecycle.trialEnd; selected.trial_days=lifecycle.trialDays;
      // Commercial terms never silently activate an establishment.
      notify('Fiche commerciale enregistrée.');
      await Promise.all([renderBiz(), renderClients(), renderOverview()]);
    } catch (e) {
      err.textContent = (e && e.body && e.body.error === 'operator-code-required')
        ? 'Code opérateur personnel requis.'
        : refused(e);
    } finally { if (selected === target) save.disabled = false; }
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
    var target = selected;
    var generation = ++featuresRenderGeneration;
    renderTypeRow();
    var wrap = document.getElementById('feat-list'); clear(wrap);
    if(!target)return;
    var feats;
    try { feats = await store.config(target.merchant); }
    catch(_){if(selected===target && generation===featuresRenderGeneration)wrap.appendChild(h('p',{class:'empty'},'Configuration indisponible. Aucune modification possible.'));return;}
    if (selected !== target || generation !== featuresRenderGeneration) return;
    modulesForType(selected.type).forEach(function(grp){
      if (!grp.items.length) return;
      wrap.appendChild(h('p', { class:'sub featgrp' }, grp.title));
      grp.items.forEach(function(mod){
        var st = featState(feats, mod, selected.type, target.merchant);
        var pill = h('span', { class:'fst' + (st.on ? ' on' : '') }, st.on ? 'Activé' : 'Désactivé');
        var sw = h('button', { class:'sw', role:'switch', disabled:SENIOR === false,
          'aria-checked': st.on ? 'true':'false', 'aria-label':mod.label });
        sw.addEventListener('click', async function(){
          if(selected!==target)return;
          sw.disabled=true; pill.textContent='Enregistrement…';
          try {
            var snapshot = LIVE ? await api('/config?merchant='+encodeURIComponent(target.merchant)) : null;
            var cur = snapshot ? snapshot.features : await store.config(target.merchant);
            if(selected!==target)return;
            // Preserve the operator's visible intent even if another device
            // changed this flag before the fresh revision was read.
            var next = sw.getAttribute('aria-checked') !== 'true';
            cur[mod.key] = next;
            if(LIVE) await api('/config',{method:'PATCH',body:JSON.stringify({merchant:target.merchant,feature:mod.key,enabled:next,revision:snapshot.revision})});
            else await store.setConfig(target.merchant, cur, target.plan || '');
            if(selected!==target)return;
            sw.setAttribute('aria-checked', next ? 'true':'false');
            pill.className = 'fst' + (next ? ' on' : '');
            pill.textContent = next ? 'Activé' : 'Désactivé';
            src.textContent = 'Enregistré · appliqué au prochain chargement';
            renderAudit();
          } catch(error){ if(selected===target){pill.textContent=sw.getAttribute('aria-checked')==='true'?'Activé':'Désactivé';src.setAttribute('role','alert');src.textContent=refused(error);} }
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
    var rows = await store.audit(selected.merchant);
    if (stale('aud', tok)) return;
    var count = document.getElementById('aud-count');
    if (count) count.textContent = rows.length ? rows.length + ' entrée' + (rows.length === 1 ? '' : 's') : '';
    if (!rows.length) {
      wrap.appendChild(h('p', { class:'empty' },
        'Aucun geste enregistré pour ' + (selected.business || selected.merchant) + '.'));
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
  var tsRows = [];        // le dernier résultat de recherche
  var tsSel = {};         // id -> 1, la sélection en cours
  var tsOpen = '';        // le ticket déplié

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
    if (SENIOR !== false) return false;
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
    if (!selected) return;
    var tok = fresh('ts');
    lockNote(document.getElementById('ts-lock'));
    var list = document.getElementById('ts-list');
    var err = document.getElementById('ts-err');
    err.textContent = '';
    clear(list);
    clear(document.getElementById('ts-impact'));
    list.appendChild(h('p', { class:'empty', style:'padding:12px' }, 'Recherche…'));

    var data;
    try { data = await store.sales(selected.merchant, tsFilters()); }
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
    tsRows = (data && data.sales) || [];
    document.getElementById('ts-count').textContent =
      tsRows.length + ' opération' + (tsRows.length === 1 ? '' : 's') + (data && data.truncated ? ' (affinez la recherche)' : '');
    if (data && data.migration === 'needed'){
      err.textContent = 'Base pas encore migrée : la recherche fonctionne, l’annulation non. Relancez schema.sql.';
    }
    /* Une sélection qui survit à une recherche pointerait vers des lignes que
       l'opérateur ne voit plus — c'est exactement comme ça qu'on sort la
       mauvaise vente. Elle repart de zéro à chaque résultat. */
    tsSel = {}; tsOpen = '';
    clear(list);
    if (!tsRows.length){
      list.appendChild(h('p', { class:'empty', style:'padding:12px' }, 'Aucune vente pour ces critères.'));
      renderTsBar();
      return;
    }
    tsRows.forEach(function(s){ list.appendChild(tsRow(s)); });
    renderTsBar();
  }

  function tsRow(s){
    var voided = !!s.void_ts;
    var refunded = Number(s.amount) < 0;
    var box = h('input', { type:'checkbox', 'aria-label':'Sélectionner la vente ' + (s.ref || s.id) });
    box.disabled = refunded;
    box.checked = !!tsSel[s.id];
    box.addEventListener('click', function(e){
      e.stopPropagation();
      if (box.checked) tsSel[s.id] = 1; else delete tsSel[s.id];
      row.className = 'tsrow' + (box.checked ? ' on' : '') + (voided ? ' void' : '');
      renderTsBar();
    });
    var row = h('div', { class:'tsrow' + (tsSel[s.id] ? ' on' : '') + (voided ? ' void' : '') },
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
      tsOpen = (tsOpen === s.id) ? '' : s.id;
      var list = document.getElementById('ts-list');
      var scroll = list.scrollTop;
      clear(list); tsRows.forEach(function(x){ list.appendChild(tsRow(x)); });
      list.scrollTop = scroll;
    });
    if (tsOpen === s.id){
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
    var ids = Object.keys(tsSel);
    clear(bar);
    bar.hidden = !ids.length;
    if (!ids.length) return;
    var chosen = tsRows.filter(function(s){ return tsSel[s.id]; });
    var anyLive = chosen.some(function(s){ return !s.void_ts; });
    var allVoid = chosen.every(function(s){ return !!s.void_ts; });
    var total = chosen.reduce(function(a,s){ return a + (s.amount||0); }, 0);
    bar.appendChild(h('span', { class:'n' },
      ids.length + ' vente' + (ids.length === 1 ? '' : 's') + ' · ' + fmt(total) + ' MAD'));
    if (anyLive){
      bar.appendChild(h('button', { class:'mini warn', disabled: SENIOR === false,
        onClick:function(){ openImpact(chosen.map(function(s){ return s.id; }), 'void'); } },
        'Marquer comme ventes de test…'));
    }
    if (allVoid){
      bar.appendChild(h('button', { class:'mini', disabled: SENIOR === false,
        onClick:function(){ openImpact(chosen.map(function(s){ return s.id; }), 'restore'); } },
        'Remettre dans les livres…'));
    }
    bar.appendChild(h('button', { class:'mini ghost', onClick:function(){
      tsSel = {}; renderTestSales();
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
    try { imp = await store.saleImpact(selected.merchant, ids); }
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
        await store.applySales(selected.merchant, ids, action, reason, txt, !!blocked);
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
    if (!selected) return;
    var tok = fresh('acct');
    lockNote(document.getElementById('acct-lock'));
    var host = document.getElementById('acct-body');
    var err = document.getElementById('acct-err'); err.textContent = '';
    clear(host);
    host.appendChild(h('p', { class:'empty' }, 'Lecture du compte…'));
    var data;
    try { data = await store.account(selected.merchant, selected.email || ''); }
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
        h('button', { class:'mini', disabled: SENIOR === false,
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
      btn.disabled = SENIOR === false || !s.canSend;
    }
    btn.addEventListener('click', async function(){
      btn.disabled = true; btn.textContent = 'Envoi…';
      err.textContent = '';
      try {
        var r = await store.sendReset(acct.id, selected.merchant);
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
        h('b', {'data-admin-raw':''}, acct.business || selected.merchant), ' · ', acct.name || '·',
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
      var res = await store.setEmail({ accountId:acct.id, merchant:selected.merchant,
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
      if (r.f === 'login' && selected) selected.email = res.next;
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
    add.disabled = SENIOR === false && ops.length > 0;
    if (!ops.length) { wrap.appendChild(h('p', { class:'empty' }, 'Aucun opérateur. Ajoutez le premier code ci-dessous.')); return; }
    ops.forEach(function(o){
      wrap.appendChild(h('div', { class:'op-item' },
        h('b', null, '••••'),
        o.label ? h('span', { class:'nm', 'data-admin-raw':'' }, o.label) : null,
        h('span', { class:'spacer' }),
        h('button', { class:'mini danger', disabled:SENIOR === false,
          onClick:async function(e){ var button=e.currentTarget; button.disabled=true; try { await store.delOperator(o.id); renderOperators(); } catch(error){ document.getElementById('op-err').textContent=refused(error); button.disabled=false; } } }, 'Supprimer')
      ));
    });
  }

  // ── wire controls ───────────────────────────────────────────────────────────
  document.getElementById('pin-add').addEventListener('click', async function(){
    if (!selected) return;
    if (SENIOR === false) { document.getElementById('pin-err').textContent = 'Code opérateur personnel requis.'; return; }
    var err = document.getElementById('pin-err'); err.textContent = '';
    var pin = document.getElementById('pin-new').value.trim();
    var name = document.getElementById('pin-name').value.trim();
    var role = document.getElementById('pin-role').value;
    if (!/^\d{4}$/.test(pin)) { err.textContent = 'PIN à 4 chiffres.'; return; }
    var submit = document.getElementById('pin-add');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await store.addPin(selected.merchant, pin, name, role, window.KiwiAdminOwnerCodes ? await window.KiwiAdminOwnerCodes.askReplace(store, selected.merchant, role) : false);
      document.getElementById('pin-new').value = ''; document.getElementById('pin-name').value = '';
      renderPins();
    } catch(e){ err.textContent = (e.body && e.body.error === 'pin-exists') ? window.KiwiAdminI18n.text('Ce PIN existe déjà.') : refused(e); } finally { submit.disabled = false; }
  });

  document.getElementById('op-add').addEventListener('click', async function(){
    var err = document.getElementById('op-err'); err.textContent = '';
    if (SENIOR === false && !document.getElementById('op-add').disabled) {
      // Only the empty-table bootstrap reaches this branch. The server remains
      // authoritative and will refuse it if another operator appeared meanwhile.
    } else if (SENIOR === false) {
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
      CLI_Q = q.value.trim();
      clr.hidden = !CLI_Q;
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
        CRM_FILTER = b.getAttribute('data-filter') || 'all';
        [].slice.call(filters.querySelectorAll('button')).forEach(function(x){ x.classList.toggle('on', x === b); });
        renderClients();
      });
    }
    if (sort){ sort.addEventListener('change', function(){ CRM_SORT = sort.value || 'recent'; renderClients(); }); }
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
    if (!selected) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('section, header, aside, nav, dialog, [role="dialog"], .ks-shell')) return;
    deselect();
  });

  // Échap referme, sauf quand le curseur est dans un champ : là, Échap appartient
  // au champ (vider une recherche, refermer une liste déroulante native).
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape' || !selected) return;
    var a = document.activeElement;
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    deselect();
  });

  document.getElementById('refresh').addEventListener('click', function(){ boot(true); });
  document.getElementById('health-refresh').addEventListener('click', function(){ if (selected) renderHealth(); });
  document.getElementById('quit').addEventListener('click', function(){ location.href = '/'; });

  /* Revenue is operational data, so the portfolio cannot stay frozen at the
     value from page load. Fetch the roster and overview as one snapshot and
     publish it only when both requests succeed; a transient network failure
     leaves the last coherent numbers visible. */
  async function refreshPortfolioMetrics(){
    if (!LIVE || REFRESH_BUSY || METRICS_BUSY) return;
    METRICS_BUSY = true;
    try {
      var fresh = await Promise.all([api('/clients'), store.overview()]);
      var roster = fresh[0] || {}, overview = fresh[1];
      CRM_CLIENTS = roster.clients || [];
      ROSTER_LOADED = true;
      ROSTER_AT = roster.now || Date.now();
      if (typeof roster.senior === 'boolean') SENIOR = roster.senior;
      MAIL_OK = !!roster.mail;
      await Promise.all([renderOverview(overview), renderClients()]);
    } catch (_) {
      /* Keep the last complete snapshot. The manual refresh still exposes
         backend-down mode if the outage persists. */
    } finally { METRICS_BUSY = false; }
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
    if(REFRESH_BUSY)return;
    REFRESH_BUSY=true;
    try {
    if (LIVE === null || isRefresh){
      try {
        var probe = await api('/clients');
        CRM_CLIENTS = probe.clients || []; ROSTER_LOADED=true; ROSTER_AT=probe.now || Date.now();
        SENIOR=probe.senior; MAIL_OK=!!probe.mail;
        if (BACKEND_DOWN) { location.reload(); return; }
        LIVE = true; BACKEND_DOWN = false;
      } catch(e){
        if (!MOCK_ALLOWED) {
          LIVE = false; BACKEND_DOWN = true;
          renderMode(); renderUnavailable(); return;
        }
        LIVE = false; BACKEND_DOWN = false;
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
    if (selected){ await Promise.all([renderPins(), renderAttendanceLink(), renderFeatures(), renderBiz(), renderHealth(), renderAudit(), renderTestSales(), renderAccount()]); }
    } finally { REFRESH_BUSY=false; }
  }
  window.KiwiOperator = {
    snapshot:function(){return {clients:CRM_CLIENTS,now:ROSTER_AT,overview:OVERVIEW_DATA,live:LIVE};},
    open:function(merchant){var c=CRM_CLIENTS.find(function(x){return x.merchant===merchant;});if(c)return select(c);},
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
